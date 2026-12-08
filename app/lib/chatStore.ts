import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Device-only chat previews. The server never stores messages, so the last message,
 * its time and the unread count are kept here and are lost if app data is cleared.
 */
export type PreviewEntry = {
  text: string;
  ts: number;
  mine: boolean;
  unread: number;
  sender?: string;
};

export type PreviewMap = Record<string, PreviewEntry>;

const STORAGE_KEY = "chat.previews.v1";
const MAX_PREVIEW_LENGTH = 140;

export const chatKey = {
  peer: (peerId: string) => `u:${peerId}`,
  group: (groupId: string) => `g:${groupId}`,
};

let cache: PreviewMap = {};
let loaded: Promise<void> | null = null;
let activeKey: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function load(): Promise<void> {
  if (!loaded) {
    loaded = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) {
          return;
        }
        try {
          const parsed = JSON.parse(raw) as PreviewMap;
          if (parsed && typeof parsed === "object") {
            cache = { ...parsed, ...cache };
          }
        } catch {
          /* Ignore corrupt data. */
        }
      })
      .catch(() => {
        /* Previews are optional. */
      })
      .then(() => notify());
  }
  return loaded;
}

function persist() {
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cache)).catch(() => {
    /* Previews are optional. */
  });
}

export function getPreviews(): PreviewMap {
  return cache;
}

/** Marks which conversation is open so incoming messages there are not counted as unread. */
export function setActiveConversation(key: string | null) {
  activeKey = key;
  if (key && cache[key]?.unread) {
    cache = { ...cache, [key]: { ...cache[key], unread: 0 } };
    persist();
    notify();
  }
}

export async function recordMessage(
  key: string,
  message: { text: string; ts: number; mine: boolean; sender?: string }
) {
  await load();
  const previous = cache[key];
  const isOpen = activeKey === key;
  const unread = message.mine || isOpen ? 0 : (previous?.unread ?? 0) + 1;
  cache = {
    ...cache,
    [key]: {
      text: message.text.slice(0, MAX_PREVIEW_LENGTH),
      ts: message.ts,
      mine: message.mine,
      sender: message.sender,
      unread,
    },
  };
  persist();
  notify();
}

export async function markRead(key: string) {
  await load();
  const entry = cache[key];
  if (!entry || entry.unread === 0) {
    return;
  }
  cache = { ...cache, [key]: { ...entry, unread: 0 } };
  persist();
  notify();
}

export async function clearPreviews() {
  cache = {};
  activeKey = null;
  loaded = Promise.resolve();
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {
    /* Nothing to clean up. */
  });
  notify();
}

export function usePreviews(): PreviewMap {
  const [snapshot, setSnapshot] = useState<PreviewMap>(cache);

  useEffect(() => {
    const listener = () => setSnapshot(cache);
    listeners.add(listener);
    void load().then(() => setSnapshot(cache));
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return snapshot;
}

export function totalUnread(previews: PreviewMap, prefix: "u:" | "g:"): number {
  let total = 0;
  for (const [key, entry] of Object.entries(previews)) {
    if (key.startsWith(prefix)) {
      total += entry.unread;
    }
  }
  return total;
}
