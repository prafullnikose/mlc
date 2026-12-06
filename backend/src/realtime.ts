import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { chatExists, getMemberIds, isBlockedEitherWay, isGroupMember } from "./db";
import { isSupportedLang } from "./languages";
import { userIdFromToken } from "./session";

const MAX_TEXT = 4000;
const AUTH_TIMEOUT_MS = 5000;

const connections = new Map<string, Set<WebSocket>>();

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

export function notifyUser(userId: string, payload: unknown): void {
  const targets = connections.get(userId);
  if (!targets) {
    return;
  }
  const raw = JSON.stringify(payload);
  for (const target of targets) {
    if (target.readyState === WebSocket.OPEN) {
      target.send(raw);
    }
  }
}

export function attachRealtime(server: Server): void {
  const wss = new WebSocketServer({ server, path: "/ws" });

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
        sendJson(socket, { type: "auth", ok: true });
        return;
      }

      if (msg.type !== "message") {
        return;
      }

      const text = typeof msg.text === "string" ? msg.text.trim() : "";
      const lang = typeof msg.lang === "string" ? msg.lang.trim() : "";
      if (!text || text.length > MAX_TEXT || !isSupportedLang(lang)) {
        return;
      }

      const groupId = typeof msg.groupId === "string" ? msg.groupId.trim() : "";
      if (groupId) {
        if (!isGroupMember(groupId, userId)) {
          sendJson(socket, { type: "error", code: "no_group" });
          return;
        }
        const payload = {
          type: "message",
          groupId,
          from: userId,
          text,
          lang,
          ts: Date.now(),
        };
        for (const memberId of getMemberIds(groupId)) {
          if (memberId !== userId) {
            notifyUser(memberId, payload);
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

      const payload = JSON.stringify({
        type: "message",
        from: userId,
        text,
        lang,
        ts: Date.now(),
      });
      const targets = connections.get(to);
      if (!targets) {
        return;
      }
      for (const target of targets) {
        if (target.readyState === WebSocket.OPEN) {
          target.send(payload);
        }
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
