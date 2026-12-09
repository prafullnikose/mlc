import { getApiUrl } from "./config";
import { getToken } from "./session";
import type {
  BlockedUser,
  ChatListItem,
  GroupDetail,
  GroupListItem,
  IncomingContactRequest,
  IncomingGroupInvite,
  Me,
  SearchResult,
} from "./types";

type ApiErrorBody = {
  error?: string;
  suggestions?: string[];
};

export class ApiError extends Error {
  status: number;
  suggestions?: string[];

  constructor(message: string, status: number, suggestions?: string[]) {
    super(message);
    this.status = status;
    this.suggestions = suggestions;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${getApiUrl()}${path}`, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as ApiErrorBody & T;
  if (!res.ok) {
    throw new ApiError(
      (data as ApiErrorBody).error ?? `Request failed (${res.status})`,
      res.status,
      (data as ApiErrorBody).suggestions
    );
  }
  return data as T;
}

export function getMe() {
  return api<Me>("/me");
}

export function checkUsername(username: string) {
  return api<{ available: boolean; username: string; suggestions?: string[] }>(
    "/usernames/check",
    {
      method: "POST",
      body: JSON.stringify({ username }),
    }
  );
}

export function generateUsernames(seed: string) {
  return api<{ usernames: string[] }>("/usernames/generate", {
    method: "POST",
    body: JSON.stringify({ seed }),
  });
}

export function claimUsername(username: string) {
  return api<{ internalId: string; username: string }>("/usernames/claim", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function searchUser(username: string) {
  return api<SearchResult>("/contacts/search", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function sendRequest(username: string) {
  return api<SearchResult>("/contacts/requests", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function getIncomingRequests() {
  return api<{ requests: IncomingContactRequest[] }>("/contacts/requests/incoming");
}

export function acceptRequest(id: string) {
  return api<{ chatId: string; peerId: string; peerUsername: string }>(
    `/contacts/requests/${id}/accept`,
    { method: "POST" }
  );
}

export function declineRequest(id: string) {
  return api<{ ok: true }>(`/contacts/requests/${id}/decline`, {
    method: "POST",
  });
}

export function getChats() {
  return api<{ chats: ChatListItem[] }>("/chats");
}

export function blockUser(payload: { username?: string; requestId?: string }) {
  return api<{ ok: true }>("/contacts/block", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function unblockUser(username: string) {
  return api<{ ok: true }>("/contacts/unblock", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function getBlocked() {
  return api<{ users: BlockedUser[] }>("/contacts/blocked");
}

export function unfriend(username: string) {
  return api<{ ok: true }>("/contacts/unfriend", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function createGroup(name: string) {
  return api<GroupListItem>("/groups", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function getGroups() {
  return api<{ groups: GroupListItem[] }>("/groups");
}

export function getGroup(id: string) {
  return api<GroupDetail>(`/groups/${id}`);
}

export function inviteToGroup(groupId: string, username: string) {
  return api<{ ok: true; username: string; pending: true }>(`/groups/${groupId}/invites`, {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function getIncomingGroupInvites() {
  return api<{ invites: IncomingGroupInvite[] }>("/groups/invites/incoming");
}

export function acceptGroupInvite(id: string) {
  return api<{ groupId: string; groupName: string; inviterId: string }>(`/groups/invites/${id}/accept`, {
    method: "POST",
  });
}

export function declineGroupInvite(id: string) {
  return api<{ ok: true }>(`/groups/invites/${id}/decline`, {
    method: "POST",
  });
}

export function promoteGroupMember(groupId: string, username: string) {
  return api<{ ok: true }>(`/groups/${groupId}/promote`, {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function removeGroupMember(groupId: string, username: string) {
  return api<{ ok: true }>(`/groups/${groupId}/remove`, {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function leaveGroup(groupId: string, newOwnerUsername?: string) {
  return api<{ ok: true; deleted: boolean }>(`/groups/${groupId}/leave`, {
    method: "POST",
    body: JSON.stringify(newOwnerUsername ? { newOwnerUsername } : {}),
  });
}

/** Registers this device's PUBLIC MLS key. The private key never leaves the device. */
export function registerDevice(deviceId: string, publicKey: string) {
  return api<{ ok: true }>("/devices/register", {
    method: "POST",
    body: JSON.stringify({ deviceId, publicKey }),
  });
}

export function getUserDevices(userId: string) {
  return api<{ devices: { deviceId: string; publicKey: string; lastSeen: string }[] }>(
    `/devices/${encodeURIComponent(userId)}`
  );
}
