import { getApiUrl } from "./config";
import { getToken } from "./session";

export type IncomingChatMessage = {
  type: "message";
  from: string;
  text: string;
  lang: string;
  ts: number;
  groupId?: string;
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
    };

export type SocketStatus = "connecting" | "open" | "closed";

export type SocketError = {
  code: string;
};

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

export function connectChat(options: ChatSocketOptions) {
  let socket: WebSocket | null = null;
  let closedByUser = false;
  let reconnectAttempted = false;
  let authenticated = false;

  async function open() {
    const token = await getToken();
    if (!token || closedByUser) {
      options.onStatus?.("closed");
      return;
    }

    options.onStatus?.("connecting");
    const ws = new WebSocket(websocketUrl());
    socket = ws;
    authenticated = false;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "auth", token }));
    };

    ws.onmessage = (event) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== "object") {
        return;
      }
      const msg = parsed as Record<string, unknown>;
      if (msg.type === "auth" && msg.ok) {
        authenticated = true;
        options.onStatus?.("open");
        return;
      }
      if (msg.type === "error" && typeof msg.code === "string") {
        options.onError?.({ code: msg.code });
        return;
      }
      if (msg.type === "group_invite" && typeof msg.groupId === "string") {
        options.onEvent?.({
          type: "group_invite",
          groupId: msg.groupId,
          groupName: typeof msg.groupName === "string" ? msg.groupName : "",
          fromUsername: typeof msg.fromUsername === "string" ? msg.fromUsername : "",
        });
        return;
      }
      if (msg.type === "group_update" && typeof msg.groupId === "string") {
        options.onEvent?.({ type: "group_update", groupId: msg.groupId });
        return;
      }
      if (
        msg.type === "message" &&
        typeof msg.from === "string" &&
        typeof msg.text === "string"
      ) {
        options.onMessage({
          type: "message",
          from: msg.from,
          text: msg.text,
          lang: typeof msg.lang === "string" ? msg.lang : "",
          ts: typeof msg.ts === "number" ? msg.ts : Date.now(),
          groupId: typeof msg.groupId === "string" && msg.groupId ? msg.groupId : undefined,
        });
      }
    };

    ws.onclose = () => {
      authenticated = false;
      options.onStatus?.("closed");
      if (!closedByUser && !reconnectAttempted) {
        reconnectAttempted = true;
        void open();
      }
    };
  }

  void open();

  return {
    sendMessage(to: string, text: string, lang: string): boolean {
      const trimmed = text.trim();
      if (!trimmed || !lang || !socket || socket.readyState !== WebSocket.OPEN || !authenticated) {
        return false;
      }
      socket.send(JSON.stringify({ type: "message", to, text: trimmed, lang }));
      return true;
    },
    sendGroupMessage(groupId: string, text: string, lang: string): boolean {
      const trimmed = text.trim();
      if (
        !trimmed ||
        !lang ||
        !groupId ||
        !socket ||
        socket.readyState !== WebSocket.OPEN ||
        !authenticated
      ) {
        return false;
      }
      socket.send(JSON.stringify({ type: "message", groupId, text: trimmed, lang }));
      return true;
    },
    close() {
      closedByUser = true;
      socket?.close();
      socket = null;
    },
  };
}
