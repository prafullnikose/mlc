import { getApiUrl } from "./config";
import { getMe } from "./api";
import { getToken } from "./session";
import {
  buildJoinFrame,
  decryptPayload,
  dmConversationId,
  encryptPayload,
  ensureDeviceRegistered,
  getDeviceId,
  groupConversationId,
  handleHandshakeFrame,
  hasSession,
  isJoinPending,
  isMlsAvailable,
  type HandshakeFrame,
  type OutgoingHandshakeFrame,
} from "./mls";

/** A message after decrypt-after-receive: the server only ever relayed ciphertext. */
export type IncomingChatMessage = {
  type: "message";
  from: string;
  text: string;
  lang: string;
  ts: number;
  groupId?: string;
  chatId?: string;
};

export type IncomingSocketEvent =
  | {
      type: "group_invite";
      groupId: string;
      groupName: string;
      fromUsername: string;
    }
  | {
      type: "group_update";
      groupId: string;
      joinedUserId?: string;
      inviterId?: string;
    }
  | {
      /** An MLS session for this conversation was just established on this device. */
      type: "session_ready";
      conversationId: string;
    };

export type SocketStatus = "connecting" | "open" | "closed";

export type SocketError = {
  code: string;
};

export type SendResult = "sent" | "offline" | "no_session" | "failed";

type ChatSocketOptions = {
  onMessage: (message: IncomingChatMessage) => void;
  onStatus?: (status: SocketStatus) => void;
  onError?: (error: SocketError) => void;
  onEvent?: (event: IncomingSocketEvent) => void;
};

function websocketUrl(): string {
  const url = new URL(getApiUrl());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = "";
  url.hash = "";
  return url.toString();
}

const MAX_RECONNECTS = 5;
const MAX_OUTBOX = 50;

/**
 * One shared authenticated WebSocket for the whole app. MLS advances its key schedule on
 * every message and commit, so each incoming frame must be processed exactly once and in
 * order. The hub does that and then fans the decrypted result out to every screen.
 */
const subscribers = new Set<ChatSocketOptions>();
let socket: WebSocket | null = null;
let status: SocketStatus = "closed";
let authenticated = false;
let generation = 0;
let reconnectAttempts = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let myUserId: string | null = null;
let inbound: Promise<void> = Promise.resolve();
const outbox: string[] = [];
const requesting = new Set<string>();

function setStatus(next: SocketStatus) {
  status = next;
  for (const sub of [...subscribers]) {
    sub.onStatus?.(next);
  }
}

function emitError(error: SocketError) {
  for (const sub of [...subscribers]) {
    sub.onError?.(error);
  }
}

function emitEvent(event: IncomingSocketEvent) {
  for (const sub of [...subscribers]) {
    sub.onEvent?.(event);
  }
}

function emitMessage(message: IncomingChatMessage) {
  for (const sub of [...subscribers]) {
    sub.onMessage(message);
  }
}

function sendRaw(payload: unknown): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN || !authenticated) {
    return false;
  }
  socket.send(JSON.stringify(payload));
  return true;
}

function sendHandshake(frame: OutgoingHandshakeFrame) {
  if (sendRaw(frame)) {
    return;
  }
  // Not connected yet: hold the frame (in memory) and send it once authenticated.
  outbox.push(JSON.stringify(frame));
  while (outbox.length > MAX_OUTBOX) {
    outbox.shift();
  }
}

function flushOutbox() {
  while (outbox.length > 0 && socket && socket.readyState === WebSocket.OPEN) {
    socket.send(outbox.shift() as string);
  }
}

async function ensureMyUserId(): Promise<string | null> {
  if (!myUserId) {
    myUserId = await getMe()
      .then((me) => me.internalId)
      .catch(() => null);
  }
  return myUserId;
}

async function processHandshake(frame: HandshakeFrame) {
  const me = await ensureMyUserId();
  if (!me) {
    return;
  }
  await handleHandshakeFrame(frame, {
    myUserId: me,
    send: sendHandshake,
    onSessionReady: (conversationId) => emitEvent({ type: "session_ready", conversationId }),
  });
}

async function processMessage(msg: Record<string, unknown>) {
  if (typeof msg.from !== "string" || typeof msg.ciphertext !== "string") {
    return;
  }
  const from = msg.from;
  const groupId = typeof msg.groupId === "string" && msg.groupId ? msg.groupId : undefined;
  const chatId = typeof msg.chatId === "string" && msg.chatId ? msg.chatId : undefined;
  const conversationId = groupId
    ? groupConversationId(groupId)
    : chatId
      ? dmConversationId(chatId)
      : null;
  if (!conversationId || !isMlsAvailable()) {
    emitError({ code: "no_session" });
    return;
  }
  if (!hasSession(conversationId)) {
    // E.g. app data was cleared: ask the sender to add this device again.
    void requestSession(conversationId, from);
    emitError({ code: "no_session" });
    return;
  }
  try {
    const decrypted = decryptPayload(conversationId, msg.ciphertext);
    emitMessage({
      type: "message",
      from,
      text: decrypted.text,
      lang: decrypted.lang,
      ts: typeof msg.ts === "number" ? msg.ts : Date.now(),
      groupId,
      chatId,
    });
  } catch (e) {
    console.log("[MLS] could not decrypt a message:", e);
    emitError({ code: "decrypt_failed" });
  }
}

function enqueue(task: () => Promise<void>) {
  inbound = inbound.then(task).catch((e) => {
    console.log("[socket] frame handling failed:", e);
  });
}

function handleFrame(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== "object") {
    return;
  }
  const msg = parsed as Record<string, unknown>;

  if (msg.type === "auth" && msg.ok) {
    authenticated = true;
    reconnectAttempts = 0;
    setStatus("open");
    flushOutbox();
    return;
  }
  if (msg.type === "error" && typeof msg.code === "string") {
    emitError({ code: msg.code });
    return;
  }
  if (msg.type === "group_invite" && typeof msg.groupId === "string") {
    emitEvent({
      type: "group_invite",
      groupId: msg.groupId,
      groupName: typeof msg.groupName === "string" ? msg.groupName : "",
      fromUsername: typeof msg.fromUsername === "string" ? msg.fromUsername : "",
    });
    return;
  }
  if (msg.type === "group_update" && typeof msg.groupId === "string") {
    emitEvent({
      type: "group_update",
      groupId: msg.groupId,
      joinedUserId: typeof msg.joinedUserId === "string" ? msg.joinedUserId : undefined,
      inviterId: typeof msg.inviterId === "string" ? msg.inviterId : undefined,
    });
    return;
  }
  if (
    (msg.type === "mls_join" || msg.type === "mls_welcome" || msg.type === "mls_commit") &&
    typeof msg.conversationId === "string" &&
    typeof msg.from === "string" &&
    typeof msg.data === "string"
  ) {
    const frame: HandshakeFrame = {
      type: msg.type,
      conversationId: msg.conversationId,
      from: msg.from,
      data: msg.data,
      deviceId: typeof msg.deviceId === "string" ? msg.deviceId : undefined,
    };
    enqueue(() => processHandshake(frame));
    return;
  }
  if (msg.type === "message") {
    enqueue(() => processMessage(msg));
  }
}

async function open() {
  const mine = ++generation;
  const token = await getToken();
  if (!token || subscribers.size === 0) {
    setStatus("closed");
    return;
  }
  setStatus("connecting");

  // Create/load this device's identity and publish its public key before authenticating.
  if (isMlsAvailable()) {
    await ensureDeviceRegistered(token);
  }
  if (mine !== generation || subscribers.size === 0) {
    return;
  }

  const ws = new WebSocket(websocketUrl());
  socket = ws;
  authenticated = false;

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: "auth", token, deviceId: getDeviceId() ?? undefined }));
  };
  ws.onmessage = (event) => handleFrame(String(event.data));
  ws.onclose = () => {
    if (socket !== ws) {
      return;
    }
    socket = null;
    authenticated = false;
    setStatus("closed");
    if (subscribers.size > 0 && reconnectAttempts < MAX_RECONNECTS && !reconnectTimer) {
      const delay = Math.min(1000 * 2 ** reconnectAttempts, 15000);
      reconnectAttempts += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (subscribers.size > 0) {
          void open();
        }
      }, delay);
    }
  };
}

function stopHub() {
  generation += 1;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const current = socket;
  socket = null;
  authenticated = false;
  reconnectAttempts = 0;
  outbox.length = 0;
  myUserId = null;
  current?.close();
  status = "closed";
}

/**
 * Asks `hostUserId` to add this device to the MLS conversation (1-to-1 or group alike).
 * Called right after accepting a contact request or group invite, and whenever a
 * conversation is opened without a local session.
 */
export async function requestSession(conversationId: string, hostUserId: string): Promise<void> {
  if (
    !isMlsAvailable() ||
    requesting.has(conversationId) ||
    hasSession(conversationId) ||
    isJoinPending(conversationId)
  ) {
    return;
  }
  requesting.add(conversationId);
  try {
    const frame = await buildJoinFrame(conversationId, hostUserId);
    if (frame) {
      sendHandshake(frame);
    }
  } finally {
    requesting.delete(conversationId);
  }
}

export function connectChat(options: ChatSocketOptions) {
  subscribers.add(options);
  options.onStatus?.(status);
  if (subscribers.size === 1 || (!socket && !reconnectTimer)) {
    reconnectAttempts = 0;
    void open();
  }

  return {
    /** Encrypts `text` for the 1-to-1 session of `chatId`, then relays only the ciphertext. */
    sendMessage(to: string, chatId: string, text: string, lang: string): SendResult {
      const trimmed = text.trim();
      if (!trimmed || !lang || !chatId || !isMlsAvailable()) {
        return "failed";
      }
      if (!socket || socket.readyState !== WebSocket.OPEN || !authenticated) {
        return "offline";
      }
      const conversationId = dmConversationId(chatId);
      if (!hasSession(conversationId)) {
        return "no_session";
      }
      try {
        const ciphertext = encryptPayload(conversationId, trimmed, lang);
        return sendRaw({ type: "message", to, ciphertext }) ? "sent" : "offline";
      } catch (e) {
        console.log("[MLS] encrypt failed:", e);
        return "failed";
      }
    },
    /** Encrypts `text` once for the group's MLS session; every member decrypts it themselves. */
    sendGroupMessage(groupId: string, text: string, lang: string): SendResult {
      const trimmed = text.trim();
      if (!trimmed || !lang || !groupId || !isMlsAvailable()) {
        return "failed";
      }
      if (!socket || socket.readyState !== WebSocket.OPEN || !authenticated) {
        return "offline";
      }
      const conversationId = groupConversationId(groupId);
      if (!hasSession(conversationId)) {
        return "no_session";
      }
      try {
        const ciphertext = encryptPayload(conversationId, trimmed, lang);
        return sendRaw({ type: "message", groupId, ciphertext }) ? "sent" : "offline";
      } catch (e) {
        console.log("[MLS] encrypt failed:", e);
        return "failed";
      }
    },
    close() {
      if (!subscribers.delete(options)) {
        return;
      }
      if (subscribers.size === 0) {
        stopHub();
      }
    },
  };
}
