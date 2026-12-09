import { AppState, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import { ApiError, getGroup, getUserDevices, registerDevice } from "./api";

/**
 * End-to-end encryption (Module 5, Stage 3) on top of the native OpenMLS bridge.
 *
 * Every conversation is one MLS group, whether it is a 1-to-1 chat or a group chat:
 *   dm:<chatId>     1-to-1 chat (Module 4)
 *   grp:<groupId>   group chat (Module 6)
 * so the same handshake and the same encrypt/decrypt code serves both.
 *
 * The device identity (private key) and MLS state live only in SecureStore on this device.
 * The backend receives the public key plus opaque ciphertext / handshake blobs.
 */

type MlsNative = {
  mlsInit(
    deviceId: string,
    keyPairHex: string | undefined,
    stateHex: string | undefined
  ): { publicKeyHex: string; keyPairHex: string };
  mlsExportState(): string;
  mlsCreateKeyPackage(): string;
  mlsCreateGroup(conversationId: string): void;
  mlsHasGroup(conversationId: string): boolean;
  mlsDeleteGroup(conversationId: string): void;
  mlsAddMember(
    conversationId: string,
    keyPackageHex: string,
    expectedPublicKeyHex: string
  ): { commitsHex: string[]; welcomeHex: string };
  mlsJoinFromWelcome(conversationId: string, welcomeHex: string): void;
  mlsEncrypt(conversationId: string, plaintext: string): string;
  mlsProcessIncoming(
    conversationId: string,
    messageHex: string
  ): { kind: string; plaintext: string };
};

export type HandshakeType = "mls_join" | "mls_welcome" | "mls_commit";

/** A handshake frame as relayed by the server (opaque hex payload in `data`). */
export type HandshakeFrame = {
  type: HandshakeType;
  conversationId: string;
  from: string;
  data: string;
  deviceId?: string;
};

export type OutgoingHandshakeFrame = {
  type: HandshakeType;
  conversationId: string;
  to: string;
  data: string;
  deviceId?: string;
};

const KEY_DEVICE_ID = "mchat.mls.deviceId";
const KEY_PAIR = "mchat.mls.keyPair";
const KEY_STATE_COUNT = "mchat.mls.state.count";
const KEY_STATE_PART = "mchat.mls.state.";
const STATE_CHUNK = 16000;
const PERSIST_DEBOUNCE_MS = 300;
const PENDING_JOIN_MS = 2 * 60 * 1000;

export const dmConversationId = (chatId: string) => `dm:${chatId}`;
export const groupConversationId = (groupId: string) => `grp:${groupId}`;

let native: MlsNative | null = null;
let initPromise: Promise<boolean> | null = null;
let deviceId: string | null = null;
let publicKeyHex: string | null = null;
let registeredFor: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let appStateHooked = false;

/** Conversations where this device asked to be added and is waiting for a Welcome. */
const pendingJoins = new Map<string, number>();

function loadNative(): MlsNative | null {
  if (Platform.OS !== "android") {
    return null;
  }
  if (!native) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      native = require("react-native-mls") as MlsNative;
    } catch (e) {
      console.log("[MLS] native bridge unavailable:", e);
      return null;
    }
  }
  return native;
}

/** Encryption needs the Android native bridge; other platforms cannot chat in this build. */
export function isMlsAvailable(): boolean {
  return Platform.OS === "android";
}

async function readState(): Promise<string | undefined> {
  const countRaw = await SecureStore.getItemAsync(KEY_STATE_COUNT);
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
  if (!count) {
    return undefined;
  }
  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const part = await SecureStore.getItemAsync(`${KEY_STATE_PART}${i}`);
    if (part === null) {
      return undefined;
    }
    parts.push(part);
  }
  return parts.join("");
}

async function writeState(state: string): Promise<void> {
  const previousRaw = await SecureStore.getItemAsync(KEY_STATE_COUNT);
  const previous = previousRaw ? Number.parseInt(previousRaw, 10) : 0;
  const count = Math.ceil(state.length / STATE_CHUNK);
  for (let i = 0; i < count; i += 1) {
    await SecureStore.setItemAsync(
      `${KEY_STATE_PART}${i}`,
      state.slice(i * STATE_CHUNK, (i + 1) * STATE_CHUNK)
    );
  }
  await SecureStore.setItemAsync(KEY_STATE_COUNT, String(count));
  for (let i = count; i < previous; i += 1) {
    await SecureStore.deleteItemAsync(`${KEY_STATE_PART}${i}`);
  }
}

async function clearStoredIdentity(): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(KEY_STATE_COUNT);
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
  for (let i = 0; i < count; i += 1) {
    await SecureStore.deleteItemAsync(`${KEY_STATE_PART}${i}`);
  }
  await SecureStore.deleteItemAsync(KEY_STATE_COUNT);
  await SecureStore.deleteItemAsync(KEY_PAIR);
  await SecureStore.deleteItemAsync(KEY_DEVICE_ID);
}

async function persistNow(): Promise<void> {
  const mls = loadNative();
  if (!mls || !deviceId) {
    return;
  }
  try {
    await writeState(mls.mlsExportState());
  } catch (e) {
    console.log("[MLS] could not save session state:", e);
  }
}

/** MLS ratchets forward on every message, so state is saved after each change. */
function schedulePersist(): void {
  if (persistTimer) {
    return;
  }
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistNow();
  }, PERSIST_DEBOUNCE_MS);
}

function flushPersist(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
    void persistNow();
  }
}

/**
 * Loads (or, on first launch, creates) this device's identity. The private key is
 * generated inside the Rust core and is only ever written to SecureStore.
 */
export function initMls(): Promise<boolean> {
  if (!initPromise) {
    initPromise = (async () => {
      const mls = loadNative();
      if (!mls) {
        return false;
      }
      try {
        let id = await SecureStore.getItemAsync(KEY_DEVICE_ID);
        const keyPair = (await SecureStore.getItemAsync(KEY_PAIR)) ?? undefined;
        if (!id || !keyPair) {
          id = randomUUID();
        }
        const state = keyPair ? await readState() : undefined;
        const keys = mls.mlsInit(id, keyPair, state);
        await SecureStore.setItemAsync(KEY_DEVICE_ID, id);
        await SecureStore.setItemAsync(KEY_PAIR, keys.keyPairHex);
        deviceId = id;
        publicKeyHex = keys.publicKeyHex;
        if (!appStateHooked) {
          appStateHooked = true;
          AppState.addEventListener("change", (next) => {
            if (next !== "active") {
              flushPersist();
            }
          });
        }
        return true;
      } catch (e) {
        console.log("[MLS] init failed:", e);
        initPromise = null;
        return false;
      }
    })();
  }
  return initPromise;
}

export function getDeviceId(): string | null {
  return deviceId;
}

/** Registers this device's PUBLIC key with the backend (device list). Safe to repeat. */
export async function ensureDeviceRegistered(token: string): Promise<boolean> {
  if (registeredFor === token) {
    return true;
  }
  if (!(await initMls()) || !deviceId || !publicKeyHex) {
    return false;
  }
  try {
    await registerDevice(deviceId, publicKeyHex);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      // This device id belongs to another account: start over with a fresh identity.
      await resetMls();
      if (!(await initMls()) || !deviceId || !publicKeyHex) {
        return false;
      }
      try {
        await registerDevice(deviceId, publicKeyHex);
      } catch (retryError) {
        console.log("[MLS] device registration failed:", retryError);
        return false;
      }
    } else {
      console.log("[MLS] device registration failed:", e);
      return false;
    }
  }
  registeredFor = token;
  return true;
}

/** Forgets this device's identity and sessions (used on sign-out). */
export async function resetMls(): Promise<void> {
  if (!isMlsAvailable()) {
    return;
  }
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  initPromise = null;
  deviceId = null;
  publicKeyHex = null;
  registeredFor = null;
  pendingJoins.clear();
  await clearStoredIdentity().catch(() => undefined);
}

export function hasSession(conversationId: string): boolean {
  const mls = loadNative();
  return Boolean(mls && deviceId && mls.mlsHasGroup(conversationId));
}

/** Group creator: the MLS group exists as soon as the chat group does. */
export async function createGroupSession(conversationId: string): Promise<void> {
  if (!(await initMls())) {
    return;
  }
  loadNative()?.mlsCreateGroup(conversationId);
  schedulePersist();
}

export function isJoinPending(conversationId: string): boolean {
  const at = pendingJoins.get(conversationId);
  if (at === undefined) {
    return false;
  }
  if (Date.now() - at > PENDING_JOIN_MS) {
    pendingJoins.delete(conversationId);
    return false;
  }
  return true;
}

/**
 * Joiner side of the handshake, identical for 1-to-1 and groups: send a fresh KeyPackage to
 * the host, who adds this device to the MLS group and answers with a Welcome.
 */
export async function buildJoinFrame(
  conversationId: string,
  hostUserId: string
): Promise<OutgoingHandshakeFrame | null> {
  if (!(await initMls()) || !deviceId) {
    return null;
  }
  const mls = loadNative();
  if (!mls) {
    return null;
  }
  const data = mls.mlsCreateKeyPackage();
  schedulePersist();
  pendingJoins.set(conversationId, Date.now());
  return { type: "mls_join", conversationId, to: hostUserId, data, deviceId };
}

type HandshakeContext = {
  myUserId: string;
  send: (frame: OutgoingHandshakeFrame) => void;
  onSessionReady: (conversationId: string) => void;
};

async function hostJoin(frame: HandshakeFrame, ctx: HandshakeContext): Promise<void> {
  const mls = loadNative();
  if (!mls || !frame.deviceId) {
    return;
  }
  const { conversationId } = frame;
  const isDm = conversationId.startsWith("dm:");

  // Both sides asked the other to host: the smaller user id hosts, the other waits.
  if (isJoinPending(conversationId) && ctx.myUserId > frame.from) {
    return;
  }

  if (!isDm && !mls.mlsHasGroup(conversationId)) {
    console.log("[MLS] cannot add a member: no local session for", conversationId);
    return;
  }

  // Never trust the relayed KeyPackage on its own: it must be signed with the public key the
  // backend has on file for that user's device.
  const { devices } = await getUserDevices(frame.from);
  const device = devices.find((d) => d.deviceId === frame.deviceId);
  if (!device) {
    console.log("[MLS] unknown device, refusing to add it");
    return;
  }

  // Everyone already in a group must apply the same commit(s) to stay in sync. Look the
  // members up before touching local state so a network failure cannot leave us ahead.
  const others = isDm
    ? []
    : (await getGroup(conversationId.slice(4))).members
        .map((m) => m.userId)
        .filter((id) => id !== ctx.myUserId && id !== frame.from);

  if (isDm) {
    // A 1-to-1 session is always exactly two devices, so (re)start it fresh.
    mls.mlsDeleteGroup(conversationId);
    mls.mlsCreateGroup(conversationId);
  }
  const added = mls.mlsAddMember(conversationId, frame.data, device.publicKey);
  schedulePersist();

  for (const memberId of others) {
    for (const commit of added.commitsHex) {
      ctx.send({ type: "mls_commit", conversationId, to: memberId, data: commit });
    }
  }
  ctx.send({
    type: "mls_welcome",
    conversationId,
    to: frame.from,
    data: added.welcomeHex,
  });
  pendingJoins.delete(conversationId);
}

/** Handles one relayed handshake frame (join request, welcome or commit). */
export async function handleHandshakeFrame(
  frame: HandshakeFrame,
  ctx: HandshakeContext
): Promise<void> {
  if (!(await initMls())) {
    return;
  }
  const mls = loadNative();
  if (!mls) {
    return;
  }
  try {
    if (frame.type === "mls_join") {
      await hostJoin(frame, ctx);
    } else if (frame.type === "mls_welcome") {
      mls.mlsJoinFromWelcome(frame.conversationId, frame.data);
      pendingJoins.delete(frame.conversationId);
      schedulePersist();
      ctx.onSessionReady(frame.conversationId);
    } else if (frame.type === "mls_commit") {
      if (mls.mlsHasGroup(frame.conversationId)) {
        mls.mlsProcessIncoming(frame.conversationId, frame.data);
        schedulePersist();
      }
    }
  } catch (e) {
    console.log(`[MLS] ${frame.type} failed:`, e);
  }
}

/** Encrypts text + language into one MLS ciphertext. The server only ever receives this. */
export function encryptPayload(conversationId: string, text: string, lang: string): string {
  const mls = loadNative();
  if (!mls) {
    throw new Error("Encryption is not available on this device.");
  }
  const ciphertext = mls.mlsEncrypt(conversationId, JSON.stringify({ t: text, l: lang }));
  schedulePersist();
  return ciphertext;
}

export function decryptPayload(
  conversationId: string,
  ciphertextHex: string
): { text: string; lang: string } {
  const mls = loadNative();
  if (!mls) {
    throw new Error("Encryption is not available on this device.");
  }
  const result = mls.mlsProcessIncoming(conversationId, ciphertextHex);
  schedulePersist();
  if (result.kind !== "application") {
    throw new Error(`Unexpected MLS message (${result.kind}).`);
  }
  const parsed = JSON.parse(result.plaintext) as { t?: unknown; l?: unknown };
  if (typeof parsed.t !== "string") {
    throw new Error("Malformed message payload.");
  }
  return { text: parsed.t, lang: typeof parsed.l === "string" ? parsed.l : "" };
}
