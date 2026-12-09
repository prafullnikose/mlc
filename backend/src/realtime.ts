import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import {
  chatExists,
  getChatId,
  getChatMembers,
  getMemberIds,
  isBlockedEitherWay,
  isGroupMember,
  touchDevice,
} from "./db";
import { userIdFromToken } from "./session";

/**
 * Module 5 (end-to-end encryption): this relay only ever handles ciphertext.
 *
 * - `message` frames carry an MLS ciphertext (hex). Frames that carry plaintext are rejected.
 * - `mls_join` / `mls_welcome` / `mls_commit` frames carry MLS handshake data (hex) that is
 *   opaque to the server. They are relayed in memory only, never written to SQLite.
 */

const AUTH_TIMEOUT_MS = 5000;
const MAX_FRAME_BYTES = 1024 * 1024;
const MAX_CIPHERTEXT_HEX = 100_000;
const MAX_HANDSHAKE_HEX = 400_000;
const MAX_QUEUED_PER_USER = 100;
const QUEUE_TTL_MS = 10 * 60 * 1000;
const HEX = /^(?:[0-9a-fA-F]{2})+$/;
const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;

const HANDSHAKE_TYPES = new Set(["mls_join", "mls_welcome", "mls_commit"]);

const connections = new Map<string, Set<WebSocket>>();

// Handshake frames for users who are briefly offline. In memory only, bounded, and expiring.
const pendingHandshakes = new Map<string, { at: number; raw: string }[]>();

function sendJson(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function addConnection(userId: string, socket: WebSocket): void {
  let sockets = connections.get(userId);
  if (!sockets) {
    sockets = new Set();
    connections.set(userId, sockets);
  }
  sockets.add(socket);
}

function removeConnection(userId: string, socket: WebSocket): void {
  const sockets = connections.get(userId);
  if (!sockets) {
    return;
  }
  sockets.delete(socket);
  if (sockets.size === 0) {
    connections.delete(userId);
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sendRaw(userId: string, raw: string): boolean {
  const targets = connections.get(userId);
  if (!targets) {
    return false;
  }
  let delivered = false;
  for (const target of targets) {
    if (target.readyState === WebSocket.OPEN) {
      target.send(raw);
      delivered = true;
    }
  }
  return delivered;
}

export function notifyUser(userId: string, payload: unknown): void {
  sendRaw(userId, JSON.stringify(payload));
}

function queueHandshake(userId: string, raw: string): void {
  const now = Date.now();
  const list = (pendingHandshakes.get(userId) ?? []).filter((item) => now - item.at < QUEUE_TTL_MS);
  list.push({ at: now, raw });
  while (list.length > MAX_QUEUED_PER_USER) {
    list.shift();
  }
  pendingHandshakes.set(userId, list);
}

function flushHandshakes(userId: string): void {
  const list = pendingHandshakes.get(userId);
  if (!list) {
    return;
  }
  pendingHandshakes.delete(userId);
  const now = Date.now();
  for (const item of list) {
    if (now - item.at < QUEUE_TTL_MS) {
      sendRaw(userId, item.raw);
    }
  }
}

/** Both people must be allowed to talk in this conversation (open chat, or same group). */
function authorizeConversation(conversationId: string, from: string, to: string): boolean {
  if (from === to) {
    return false;
  }
  if (conversationId.startsWith("dm:")) {
    const members = getChatMembers(conversationId.slice(3));
    if (!members || !members.includes(from) || !members.includes(to)) {
      return false;
    }
    return !isBlockedEitherWay(from, to);
  }
  if (conversationId.startsWith("grp:")) {
    const groupId = conversationId.slice(4);
    return isGroupMember(groupId, from) && isGroupMember(groupId, to);
  }
  return false;
}

function isHex(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength && HEX.test(value);
}

function handleHandshake(userId: string, socket: WebSocket, msg: Record<string, unknown>): void {
  const conversationId = typeof msg.conversationId === "string" ? msg.conversationId : "";
  const to = typeof msg.to === "string" ? msg.to.trim() : "";
  const type = String(msg.type);
  if (
    !conversationId ||
    conversationId.length > 100 ||
    !to ||
    !isHex(msg.data, MAX_HANDSHAKE_HEX)
  ) {
    sendJson(socket, { type: "error", code: "bad_frame" });
    return;
  }
  if (!authorizeConversation(conversationId, userId, to)) {
    sendJson(socket, { type: "error", code: conversationId.startsWith("grp:") ? "no_group" : "no_chat" });
    return;
  }
  const frame: Record<string, unknown> = {
    type,
    conversationId,
    from: userId,
    data: msg.data,
  };
  if (type === "mls_join") {
    if (typeof msg.deviceId !== "string" || !DEVICE_ID.test(msg.deviceId)) {
      sendJson(socket, { type: "error", code: "bad_frame" });
      return;
    }
    frame.deviceId = msg.deviceId;
  }
  const raw = JSON.stringify(frame);
  if (!sendRaw(to, raw)) {
    queueHandshake(to, raw);
  }
}

function handleMessage(userId: string, socket: WebSocket, msg: Record<string, unknown>): void {
  // End-to-end encryption: the server must never be handed plaintext.
  if ("text" in msg || "lang" in msg || !isHex(msg.ciphertext, MAX_CIPHERTEXT_HEX)) {
    sendJson(socket, { type: "error", code: "ciphertext_required" });
    return;
  }

  const groupId = typeof msg.groupId === "string" ? msg.groupId.trim() : "";
  if (groupId) {
    if (!isGroupMember(groupId, userId)) {
      sendJson(socket, { type: "error", code: "no_group" });
      return;
    }
    const raw = JSON.stringify({
      type: "message",
      groupId,
      from: userId,
      ciphertext: msg.ciphertext,
      ts: Date.now(),
    });
    for (const memberId of getMemberIds(groupId)) {
      if (memberId !== userId) {
        sendRaw(memberId, raw);
      }
    }
    return;
  }

  const to = typeof msg.to === "string" ? msg.to.trim() : "";
  if (!to || to === userId) {
    return;
  }
  if (!chatExists(userId, to) || isBlockedEitherWay(userId, to)) {
    sendJson(socket, { type: "error", code: "no_chat" });
    return;
  }
  sendRaw(
    to,
    JSON.stringify({
      type: "message",
      from: userId,
      chatId: getChatId(userId, to),
      ciphertext: msg.ciphertext,
      ts: Date.now(),
    })
  );
}

export function attachRealtime(server: Server): void {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_FRAME_BYTES });

  wss.on("connection", (socket) => {
    let userId: string | null = null;

    const authTimer = setTimeout(() => {
      if (!userId) {
        socket.close(4001, "Auth timeout");
      }
    }, AUTH_TIMEOUT_MS);

    socket.on("message", (data) => {
      const raw = typeof data === "string" ? data : data.toString();
      const parsed = parseJson(raw);
      if (!parsed || typeof parsed !== "object") {
        return;
      }
      const msg = parsed as Record<string, unknown>;

      if (!userId) {
        if (msg.type !== "auth" || typeof msg.token !== "string") {
          socket.close(4001, "Auth required");
          return;
        }
        const id = userIdFromToken(msg.token);
        if (!id) {
          socket.close(4001, "Invalid token");
          return;
        }
        clearTimeout(authTimer);
        userId = id;
        addConnection(userId, socket);
        if (typeof msg.deviceId === "string" && DEVICE_ID.test(msg.deviceId)) {
          touchDevice(msg.deviceId, userId);
        }
        sendJson(socket, { type: "auth", ok: true });
        flushHandshakes(userId);
        return;
      }

      if (typeof msg.type === "string" && HANDSHAKE_TYPES.has(msg.type)) {
        handleHandshake(userId, socket, msg);
        return;
      }

      if (msg.type === "message") {
        handleMessage(userId, socket, msg);
      }
    });

    socket.on("close", () => {
      clearTimeout(authTimer);
      if (userId) {
        removeConnection(userId, socket);
      }
    });
  });
}
