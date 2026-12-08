import { useEffect, useState } from "react";
import { getIncomingGroupInvites, getIncomingRequests } from "./api";

export type BadgeCounts = {
  requests: number;
  groupInvites: number;
};

let counts: BadgeCounts = { requests: 0, groupInvites: 0 };
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

/** Re-reads pending request and group-invite counts from the server. */
export async function refreshBadgeCounts() {
  const [requests, groupInvites] = await Promise.all([
    getIncomingRequests()
      .then((data) => data.requests.length)
      .catch(() => counts.requests),
    getIncomingGroupInvites()
      .then((data) => data.invites.length)
      .catch(() => counts.groupInvites),
  ]);
  if (requests !== counts.requests || groupInvites !== counts.groupInvites) {
    counts = { requests, groupInvites };
    notify();
  }
}

export function resetBadgeCounts() {
  counts = { requests: 0, groupInvites: 0 };
  notify();
}

export function useBadgeCounts(): BadgeCounts {
  const [snapshot, setSnapshot] = useState(counts);
  useEffect(() => {
    const listener = () => setSnapshot(counts);
    listeners.add(listener);
    setSnapshot(counts);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return snapshot;
}
