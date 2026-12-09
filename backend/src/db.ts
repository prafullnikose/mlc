import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";

export type Profile = {
  internalId: string;
  username: string | null;
  phoneE164: string | null;
};

export type IdentityProvider = "google" | "apple" | "phone";

export type LinkedIdentities = {
  google: boolean;
  apple: boolean;
  phone: boolean;
};

export const IDENTITY_IN_USE =
  "This Google/Apple/phone is already used on another account. Sign in with it, or pick a different one.";

let db: DatabaseSync;

export function getDb(): DatabaseSync {
  if (!db) {
    throw new Error("Database is not initialized");
  }
  return db;
}

export function initSchema(): void {
  const dir = path.dirname(config.sqlitePath);
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(config.sqlitePath);
  db.exec(`
    create table if not exists users (
      internal_id text primary key,
      username text,
      phone_e164 text,
      created_at text not null default (datetime('now'))
    );
    create unique index if not exists users_username_lower_idx
      on users (lower(username))
      where username is not null;
    create table if not exists identities (
      provider text not null,
      subject text not null,
      user_id text not null references users(internal_id),
      email text,
      primary key (provider, subject)
    );
    create table if not exists sessions (
      token_hash text primary key,
      user_id text not null references users(internal_id),
      expires_at integer not null
    );
    create table if not exists phone_codes (
      id text primary key,
      phone_e164 text not null,
      code_hash text not null,
      expires_at integer not null
    );
    create table if not exists contact_requests (
      id text primary key,
      from_id text not null references users(internal_id),
      to_id text not null references users(internal_id),
      status text not null default 'pending',
      created_at text not null default (datetime('now')),
      responded_at text,
      unique (from_id, to_id)
    );
    create index if not exists contact_requests_to_idx
      on contact_requests (to_id, status);
    create table if not exists chats (
      id text primary key,
      user_a text not null references users(internal_id),
      user_b text not null references users(internal_id),
      created_at text not null default (datetime('now')),
      unique (user_a, user_b),
      check (user_a < user_b)
    );
    create table if not exists blocks (
      blocker_id text not null references users(internal_id),
      blocked_id text not null references users(internal_id),
      created_at text not null default (datetime('now')),
      primary key (blocker_id, blocked_id)
    );
    create table if not exists groups (
      id text primary key,
      name text not null,
      created_by text not null references users(internal_id),
      created_at text not null default (datetime('now'))
    );
    create table if not exists group_members (
      group_id text not null references groups(id),
      user_id text not null references users(internal_id),
      role text not null check (role in ('owner', 'member')),
      joined_at text not null default (datetime('now')),
      primary key (group_id, user_id)
    );
    create table if not exists group_invites (
      id text primary key,
      group_id text not null references groups(id),
      from_id text not null references users(internal_id),
      to_id text not null references users(internal_id),
      status text not null default 'pending',
      created_at text not null default (datetime('now')),
      responded_at text,
      unique (group_id, to_id)
    );
    create index if not exists group_invites_to_idx
      on group_invites (to_id, status);
    create table if not exists devices (
      device_id text primary key,
      user_id text not null references users(internal_id),
      public_key text not null,
      last_seen text not null default (datetime('now'))
    );
    create index if not exists devices_user_idx
      on devices (user_id);
  `);
  const identityCols = db.prepare(`pragma table_info(identities)`).all() as { name: string }[];
  if (!identityCols.some((col) => col.name === "email")) {
    db.exec(`alter table identities add column email text`);
  }
}

export type DeviceInfo = {
  deviceId: string;
  userId: string;
  publicKey: string;
  lastSeen: string;
};

/**
 * Stores a device's public MLS key. Only the public key is ever sent here; the private
 * key stays on the device. A device id belongs to one account: re-registering it under a
 * different account is refused (the app creates a fresh identity after sign-out).
 */
export function registerDevice(
  deviceId: string,
  userId: string,
  publicKey: string
): "ok" | "taken" {
  const existing = getDb()
    .prepare(`select user_id from devices where device_id = ?`)
    .get(deviceId) as { user_id: string } | undefined;
  if (existing && existing.user_id !== userId) {
    return "taken";
  }
  if (existing) {
    getDb()
      .prepare(
        `update devices set public_key = ?, last_seen = datetime('now') where device_id = ?`
      )
      .run(publicKey, deviceId);
  } else {
    getDb()
      .prepare(`insert into devices (device_id, user_id, public_key) values (?, ?, ?)`)
      .run(deviceId, userId, publicKey);
  }
  return "ok";
}

export function touchDevice(deviceId: string, userId: string): void {
  getDb()
    .prepare(
      `update devices set last_seen = datetime('now') where device_id = ? and user_id = ?`
    )
    .run(deviceId, userId);
}

export function listUserDevices(userId: string): DeviceInfo[] {
  const rows = getDb()
    .prepare(
      `select device_id, user_id, public_key, last_seen from devices
       where user_id = ? order by last_seen desc`
    )
    .all(userId) as {
    device_id: string;
    user_id: string;
    public_key: string;
    last_seen: string;
  }[];
  return rows.map((row) => ({
    deviceId: row.device_id,
    userId: row.user_id,
    publicKey: row.public_key,
    lastSeen: row.last_seen,
  }));
}

/** True when two accounts share a chat or at least one group (so they may see each other's keys). */
export function sharesContext(a: string, b: string): boolean {
  if (a === b || chatExists(a, b)) {
    return true;
  }
  const row = getDb()
    .prepare(
      `select 1 as ok from group_members x
       join group_members y on y.group_id = x.group_id
       where x.user_id = ? and y.user_id = ? limit 1`
    )
    .get(a, b) as { ok: number } | undefined;
  return Boolean(row);
}

function rowToProfile(row: {
  internal_id: string;
  username: string | null;
  phone_e164: string | null;
}): Profile {
  return {
    internalId: row.internal_id,
    username: row.username,
    phoneE164: row.phone_e164,
  };
}

export function getUserById(internalId: string): Profile | null {
  const row = getDb()
    .prepare(
      `select internal_id, username, phone_e164 from users where internal_id = ?`
    )
    .get(internalId) as
    | { internal_id: string; username: string | null; phone_e164: string | null }
    | undefined;
  return row ? rowToProfile(row) : null;
}

export function getUserByUsername(username: string): Profile | null {
  const row = getDb()
    .prepare(
      `select internal_id, username, phone_e164 from users where lower(username) = lower(?) limit 1`
    )
    .get(username) as
    | { internal_id: string; username: string | null; phone_e164: string | null }
    | undefined;
  return row ? rowToProfile(row) : null;
}

function setIdentityEmail(provider: IdentityProvider, subject: string, email: string | null | undefined): void {
  if (!email) {
    return;
  }
  getDb()
    .prepare(`update identities set email = ? where provider = ? and subject = ?`)
    .run(email, provider, subject);
}

export function findOrCreateUserForIdentity(
  provider: "google" | "phone",
  subject: string,
  phoneE164?: string | null,
  email?: string | null
): Profile {
  const existing = getDb()
    .prepare(
      `select u.internal_id, u.username, u.phone_e164
       from identities i
       join users u on u.internal_id = i.user_id
       where i.provider = ? and i.subject = ?`
    )
    .get(provider, subject) as
    | { internal_id: string; username: string | null; phone_e164: string | null }
    | undefined;

  if (existing) {
    if (phoneE164 && !existing.phone_e164) {
      getDb()
        .prepare(`update users set phone_e164 = ? where internal_id = ?`)
        .run(phoneE164, existing.internal_id);
      existing.phone_e164 = phoneE164;
    }
    setIdentityEmail(provider, subject, email);
    return rowToProfile(existing);
  }

  const internalId = randomUUID();
  getDb()
    .prepare(`insert into users (internal_id, phone_e164) values (?, ?)`)
    .run(internalId, phoneE164 ?? null);
  getDb()
    .prepare(`insert into identities (provider, subject, user_id, email) values (?, ?, ?, ?)`)
    .run(provider, subject, internalId, email ?? null);
  return {
    internalId,
    username: null,
    phoneE164: phoneE164 ?? null,
  };
}

export function listIdentities(userId: string): LinkedIdentities {
  const rows = getDb()
    .prepare(`select provider from identities where user_id = ?`)
    .all(userId) as { provider: string }[];
  const set = new Set(rows.map((row) => row.provider));
  return {
    google: set.has("google"),
    apple: set.has("apple"),
    phone: set.has("phone"),
  };
}

export function getIdentityEmail(userId: string, provider: IdentityProvider): string | null {
  const row = getDb()
    .prepare(`select email from identities where user_id = ? and provider = ?`)
    .get(userId, provider) as { email: string | null } | undefined;
  return row?.email ?? null;
}

export function linkIdentity(
  userId: string,
  provider: IdentityProvider,
  subject: string,
  email?: string | null
): "ok" | "taken" {
  const existing = getDb()
    .prepare(`select user_id from identities where provider = ? and subject = ?`)
    .get(provider, subject) as { user_id: string } | undefined;
  if (existing) {
    if (existing.user_id === userId) {
      setIdentityEmail(provider, subject, email);
      return "ok";
    }
    return "taken";
  }

  const alreadyHasProvider = getDb()
    .prepare(`select 1 as ok from identities where user_id = ? and provider = ?`)
    .get(userId, provider) as { ok: number } | undefined;
  if (alreadyHasProvider) {
    return "taken";
  }

  if (provider === "phone") {
    const other = getDb()
      .prepare(
        `select internal_id from users where phone_e164 = ? and internal_id != ?`
      )
      .get(subject, userId) as { internal_id: string } | undefined;
    if (other) {
      return "taken";
    }
  }

  getDb()
    .prepare(`insert into identities (provider, subject, user_id, email) values (?, ?, ?, ?)`)
    .run(provider, subject, userId, email ?? null);
  if (provider === "phone") {
    getDb()
      .prepare(`update users set phone_e164 = ? where internal_id = ?`)
      .run(subject, userId);
  }
  return "ok";
}

export function isUsernameTaken(username: string): boolean {
  const row = getDb()
    .prepare(`select 1 as ok from users where lower(username) = lower(?) limit 1`)
    .get(username) as { ok: number } | undefined;
  return Boolean(row);
}

export function createPhoneCode(
  phoneE164: string,
  codeHash: string,
  expiresAt: number
): string {
  const id = randomUUID();
  const db = getDb();
  db.prepare(`delete from phone_codes where phone_e164 = ?`).run(phoneE164);
  db.prepare(
    `insert into phone_codes (id, phone_e164, code_hash, expires_at) values (?, ?, ?, ?)`
  ).run(id, phoneE164, codeHash, expiresAt);
  return id;
}

export function takePhoneCode(id: string): {
  phoneE164: string;
  codeHash: string;
  expiresAt: number;
} | null {
  const row = getDb()
    .prepare(
      `select phone_e164, code_hash, expires_at from phone_codes where id = ?`
    )
    .get(id) as
    | { phone_e164: string; code_hash: string; expires_at: number }
    | undefined;
  if (!row) {
    return null;
  }
  getDb().prepare(`delete from phone_codes where id = ?`).run(id);
  return {
    phoneE164: row.phone_e164,
    codeHash: row.code_hash,
    expiresAt: row.expires_at,
  };
}

export function claimUsername(
  internalId: string,
  username: string
): Profile | "taken" | "already_set" {
  const current = getUserById(internalId);
  if (!current) {
    throw new Error("User not found");
  }
  if (current.username) {
    if (current.username.toLowerCase() === username.toLowerCase()) {
      return current;
    }
    return "already_set";
  }

  try {
    const result = getDb()
      .prepare(
        `update users set username = ? where internal_id = ? and username is null`
      )
      .run(username, internalId);
    if (result.changes === 0) {
      return "already_set";
    }
    return { ...current, username };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique")) {
      return "taken";
    }
    throw error;
  }
}

export type ContactRelation = "none" | "outgoing_pending" | "incoming_pending" | "connected";

export type IncomingRequest = {
  id: string;
  fromId: string;
  fromUsername: string;
  createdAt: string;
};

export type ChatSummary = {
  chatId: string;
  peerId: string;
  peerUsername: string;
  blocked: boolean;
};

type RequestRow = {
  id: string;
  from_id: string;
  to_id: string;
  status: string;
  created_at: string;
};

function sortedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function withTransaction<T>(fn: () => T): T {
  const database = getDb();
  database.exec("begin immediate");
  try {
    const result = fn();
    database.exec("commit");
    return result;
  } catch (error) {
    database.exec("rollback");
    throw error;
  }
}

function displayName(username: string | null | undefined, fallbackId: string): string {
  return username ?? fallbackId.slice(0, 8);
}

function getRequest(fromId: string, toId: string): RequestRow | null {
  const row = getDb()
    .prepare(
      `select id, from_id, to_id, status, created_at from contact_requests where from_id = ? and to_id = ?`
    )
    .get(fromId, toId) as RequestRow | undefined;
  return row ?? null;
}

function insertChat(a: string, b: string): string {
  const [userA, userB] = sortedPair(a, b);
  const existing = getDb()
    .prepare(`select id from chats where user_a = ? and user_b = ?`)
    .get(userA, userB) as { id: string } | undefined;
  if (existing) {
    return existing.id;
  }
  const id = randomUUID();
  getDb()
    .prepare(`insert into chats (id, user_a, user_b) values (?, ?, ?)`)
    .run(id, userA, userB);
  return id;
}

export function getChatId(a: string, b: string): string | null {
  const [userA, userB] = sortedPair(a, b);
  const row = getDb()
    .prepare(`select id from chats where user_a = ? and user_b = ?`)
    .get(userA, userB) as { id: string } | undefined;
  return row?.id ?? null;
}

export function getChatMembers(chatId: string): [string, string] | null {
  const row = getDb()
    .prepare(`select user_a, user_b from chats where id = ?`)
    .get(chatId) as { user_a: string; user_b: string } | undefined;
  return row ? [row.user_a, row.user_b] : null;
}

export function chatExists(a: string, b: string): boolean {
  const [userA, userB] = sortedPair(a, b);
  const row = getDb()
    .prepare(`select 1 as ok from chats where user_a = ? and user_b = ?`)
    .get(userA, userB) as { ok: number } | undefined;
  return Boolean(row);
}

export function isBlocked(blockerId: string, blockedId: string): boolean {
  const row = getDb()
    .prepare(`select 1 as ok from blocks where blocker_id = ? and blocked_id = ?`)
    .get(blockerId, blockedId) as { ok: number } | undefined;
  return Boolean(row);
}

export function isBlockedEitherWay(a: string, b: string): boolean {
  return isBlocked(a, b) || isBlocked(b, a);
}

export function relationBetween(me: string, other: string): ContactRelation {
  if (isBlockedEitherWay(me, other)) {
    return "none";
  }
  if (chatExists(me, other)) {
    return "connected";
  }
  const outgoing = getRequest(me, other);
  if (outgoing && outgoing.status === "pending") {
    return "outgoing_pending";
  }
  const incoming = getRequest(other, me);
  if (incoming && incoming.status === "pending") {
    return "incoming_pending";
  }
  return "none";
}

function reopenOutgoing(requestId: string): { relation: "outgoing_pending"; created: true } {
  getDb()
    .prepare(
      `update contact_requests
       set status = 'pending', created_at = datetime('now'), responded_at = null
       where id = ?`
    )
    .run(requestId);
  return { relation: "outgoing_pending", created: true };
}

export function createRequest(fromId: string, toId: string): {
  relation: "outgoing_pending" | "connected" | "blocked";
  created: boolean;
  chatId?: string;
} {
  if (fromId === toId) {
    throw new Error("self");
  }
  if (isBlockedEitherWay(fromId, toId)) {
    return { relation: "blocked", created: false };
  }
  if (chatExists(fromId, toId)) {
    return {
      relation: "connected",
      created: false,
      chatId: getChatId(fromId, toId) ?? undefined,
    };
  }

  const incoming = getRequest(toId, fromId);
  if (incoming && incoming.status === "pending") {
    const accepted = acceptRequest(incoming.id, fromId);
    if (accepted === "not_found" || accepted === "not_pending") {
      return { relation: "outgoing_pending", created: false };
    }
    return { relation: "connected", created: false, chatId: accepted.chatId };
  }

  const outgoing = getRequest(fromId, toId);
  if (outgoing) {
    if (outgoing.status === "pending") {
      return { relation: "outgoing_pending", created: false };
    }
    if (outgoing.status === "declined") {
      return reopenOutgoing(outgoing.id);
    }
    return { relation: "outgoing_pending", created: false };
  }

  try {
    getDb()
      .prepare(
        `insert into contact_requests (id, from_id, to_id, status) values (?, ?, ?, 'pending')`
      )
      .run(randomUUID(), fromId, toId);
    return { relation: "outgoing_pending", created: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.toLowerCase().includes("unique")) {
      throw error;
    }
    return { relation: "outgoing_pending", created: false };
  }
}

export function getIncomingRequests(userId: string): IncomingRequest[] {
  const rows = getDb()
    .prepare(
      `select r.id, r.from_id, r.created_at, u.username
       from contact_requests r
       join users u on u.internal_id = r.from_id
       where r.to_id = ? and r.status = 'pending'
       order by r.created_at desc`
    )
    .all(userId) as {
    id: string;
    from_id: string;
    created_at: string;
    username: string | null;
  }[];
  return rows.map((row) => ({
    id: row.id,
    fromId: row.from_id,
    fromUsername: displayName(row.username, row.from_id),
    createdAt: row.created_at,
  }));
}

export function acceptRequest(
  requestId: string,
  userId: string
): { chatId: string; peerId: string; peerUsername: string } | "not_found" | "not_pending" {
  const row = getDb()
    .prepare(
      `select id, from_id, to_id, status from contact_requests where id = ?`
    )
    .get(requestId) as { id: string; from_id: string; to_id: string; status: string } | undefined;
  if (!row || row.to_id !== userId) {
    return "not_found";
  }
  if (row.status !== "pending") {
    if (row.status === "accepted") {
      const peer = getUserById(row.from_id);
      const [userA, userB] = sortedPair(row.from_id, row.to_id);
      const chat = getDb()
        .prepare(`select id from chats where user_a = ? and user_b = ?`)
        .get(userA, userB) as { id: string } | undefined;
      if (chat) {
        return {
          chatId: chat.id,
          peerId: row.from_id,
          peerUsername: displayName(peer?.username, row.from_id),
        };
      }
    }
    return "not_pending";
  }

  return withTransaction(() => {
    getDb()
      .prepare(
        `update contact_requests set status = 'accepted', responded_at = datetime('now') where id = ?`
      )
      .run(requestId);
    getDb()
      .prepare(
        `update contact_requests set status = 'accepted', responded_at = datetime('now')
         where from_id = ? and to_id = ? and status = 'pending'`
      )
      .run(userId, row.from_id);
    const chatId = insertChat(row.from_id, row.to_id);
    const peer = getUserById(row.from_id);
    return {
      chatId,
      peerId: row.from_id,
      peerUsername: displayName(peer?.username, row.from_id),
    };
  });
}

export function declineRequest(
  requestId: string,
  userId: string
): "ok" | "not_found" | "not_pending" {
  const row = getDb()
    .prepare(
      `select id, to_id, status from contact_requests where id = ?`
    )
    .get(requestId) as { id: string; to_id: string; status: string } | undefined;
  if (!row || row.to_id !== userId) {
    return "not_found";
  }
  if (row.status !== "pending") {
    return row.status === "declined" ? "ok" : "not_pending";
  }
  getDb()
    .prepare(
      `update contact_requests set status = 'declined', responded_at = datetime('now') where id = ?`
    )
    .run(requestId);
  return "ok";
}

export function listChats(userId: string): ChatSummary[] {
  const rows = getDb()
    .prepare(
      `select c.id as chat_id,
              case when c.user_a = ? then c.user_b else c.user_a end as peer_id,
              u.username as peer_username
       from chats c
       join users u on u.internal_id = case when c.user_a = ? then c.user_b else c.user_a end
       where c.user_a = ? or c.user_b = ?
       order by c.created_at desc`
    )
    .all(userId, userId, userId, userId) as {
    chat_id: string;
    peer_id: string;
    peer_username: string | null;
  }[];
  return rows.map((row) => ({
    chatId: row.chat_id,
    peerId: row.peer_id,
    peerUsername: displayName(row.peer_username, row.peer_id),
    blocked: isBlockedEitherWay(userId, row.peer_id),
  }));
}

export function blockUser(blockerId: string, blockedId: string): "ok" | "self" {
  if (blockerId === blockedId) {
    return "self";
  }
  return withTransaction(() => {
    getDb()
      .prepare(`insert or ignore into blocks (blocker_id, blocked_id) values (?, ?)`)
      .run(blockerId, blockedId);
    getDb()
      .prepare(
        `delete from contact_requests
         where (from_id = ? and to_id = ?) or (from_id = ? and to_id = ?)`
      )
      .run(blockerId, blockedId, blockedId, blockerId);
    return "ok";
  });
}

export function blockUserByRequest(
  blockerId: string,
  requestId: string
): "ok" | "self" | "not_found" {
  const row = getDb()
    .prepare(`select from_id, to_id from contact_requests where id = ?`)
    .get(requestId) as { from_id: string; to_id: string } | undefined;
  if (!row || row.to_id !== blockerId) {
    return "not_found";
  }
  return blockUser(blockerId, row.from_id);
}

export function unblockUser(blockerId: string, blockedId: string): "ok" | "not_found" {
  const result = getDb()
    .prepare(`delete from blocks where blocker_id = ? and blocked_id = ?`)
    .run(blockerId, blockedId);
  if (result.changes === 0) {
    return "not_found";
  }
  return "ok";
}

export function endFriendship(userId: string, peerId: string): "ok" | "self" | "not_found" {
  if (userId === peerId) {
    return "self";
  }
  if (!chatExists(userId, peerId)) {
    return "not_found";
  }
  return withTransaction(() => {
    const [userA, userB] = sortedPair(userId, peerId);
    getDb().prepare(`delete from chats where user_a = ? and user_b = ?`).run(userA, userB);
    getDb()
      .prepare(
        `delete from contact_requests
         where (from_id = ? and to_id = ?) or (from_id = ? and to_id = ?)`
      )
      .run(userId, peerId, peerId, userId);
    return "ok";
  });
}

export function listBlocked(blockerId: string): { username: string }[] {
  const rows = getDb()
    .prepare(
      `select u.username
       from blocks b
       join users u on u.internal_id = b.blocked_id
       where b.blocker_id = ? and u.username is not null
       order by b.created_at desc`
    )
    .all(blockerId) as { username: string }[];
  return rows.map((row) => ({ username: row.username }));
}

export const GROUP_MEMBER_CAP = 50;

export type GroupRole = "owner" | "member";

export type GroupSummary = {
  groupId: string;
  name: string;
  role: GroupRole;
  memberCount: number;
};

export type GroupMemberInfo = {
  userId: string;
  username: string;
  role: GroupRole;
};

export type GroupDetail = {
  groupId: string;
  name: string;
  myRole: GroupRole;
  members: GroupMemberInfo[];
};

export type IncomingGroupInvite = {
  id: string;
  groupId: string;
  groupName: string;
  fromUsername: string;
  createdAt: string;
};

export type CreateGroupInviteResult =
  | "created"
  | "reopened"
  | "already_pending"
  | "already_member"
  | "not_owner"
  | "blocked"
  | "self"
  | "not_found"
  | "full";

export type AcceptGroupInviteResult =
  | { groupId: string; groupName: string; inviterId: string }
  | "not_found"
  | "not_pending"
  | "full";

export type PromoteResult =
  | "ok"
  | "already_owner"
  | "not_owner"
  | "not_member"
  | "not_found";

export type RemoveMemberResult =
  | "ok"
  | "not_owner"
  | "not_member"
  | "is_owner"
  | "self"
  | "not_found";

export type LeaveGroupResult =
  | "ok"
  | "deleted"
  | "needs_successor"
  | "invalid_successor"
  | "not_member";

function isGroupRole(value: string): value is GroupRole {
  return value === "owner" || value === "member";
}

function getGroupName(groupId: string): string | null {
  const row = getDb()
    .prepare(`select name from groups where id = ?`)
    .get(groupId) as { name: string } | undefined;
  return row?.name ?? null;
}

function countGroupMembers(groupId: string): number {
  const row = getDb()
    .prepare(`select count(*) as n from group_members where group_id = ?`)
    .get(groupId) as { n: number };
  return Number(row.n);
}

function countPendingGroupInvites(groupId: string): number {
  const row = getDb()
    .prepare(
      `select count(*) as n from group_invites where group_id = ? and status = 'pending'`
    )
    .get(groupId) as { n: number };
  return Number(row.n);
}

function deleteGroup(groupId: string): void {
  getDb().prepare(`delete from group_invites where group_id = ?`).run(groupId);
  getDb().prepare(`delete from group_members where group_id = ?`).run(groupId);
  getDb().prepare(`delete from groups where id = ?`).run(groupId);
}

function reopenGroupInvite(inviteId: string, fromId: string): void {
  getDb()
    .prepare(
      `update group_invites
       set status = 'pending', from_id = ?, created_at = datetime('now'), responded_at = null
       where id = ?`
    )
    .run(fromId, inviteId);
}

export function getMemberRole(groupId: string, userId: string): GroupRole | null {
  const row = getDb()
    .prepare(`select role from group_members where group_id = ? and user_id = ?`)
    .get(groupId, userId) as { role: string } | undefined;
  if (!row || !isGroupRole(row.role)) {
    return null;
  }
  return row.role;
}

export function isGroupMember(groupId: string, userId: string): boolean {
  return getMemberRole(groupId, userId) !== null;
}

export function getMemberIds(groupId: string): string[] {
  const rows = getDb()
    .prepare(`select user_id from group_members where group_id = ?`)
    .all(groupId) as { user_id: string }[];
  return rows.map((row) => row.user_id);
}

export function createGroup(userId: string, name: string): GroupSummary {
  const id = randomUUID();
  return withTransaction(() => {
    getDb()
      .prepare(`insert into groups (id, name, created_by) values (?, ?, ?)`)
      .run(id, name, userId);
    getDb()
      .prepare(`insert into group_members (group_id, user_id, role) values (?, ?, 'owner')`)
      .run(id, userId);
    return { groupId: id, name, role: "owner", memberCount: 1 };
  });
}

export function listGroups(userId: string): GroupSummary[] {
  const rows = getDb()
    .prepare(
      `select g.id as group_id,
              g.name as name,
              m.role as role,
              (select count(*) from group_members gm where gm.group_id = g.id) as member_count
       from groups g
       join group_members m on m.group_id = g.id
       where m.user_id = ?
       order by g.created_at desc`
    )
    .all(userId) as {
    group_id: string;
    name: string;
    role: string;
    member_count: number;
  }[];
  return rows.flatMap((row) => {
    if (!isGroupRole(row.role)) {
      return [];
    }
    return [
      {
        groupId: row.group_id,
        name: row.name,
        role: row.role,
        memberCount: Number(row.member_count),
      },
    ];
  });
}

export function getGroup(groupId: string, userId: string): GroupDetail | "not_member" {
  const myRole = getMemberRole(groupId, userId);
  if (!myRole) {
    return "not_member";
  }
  const name = getGroupName(groupId);
  if (!name) {
    return "not_member";
  }
  const rows = getDb()
    .prepare(
      `select m.user_id, m.role, u.username
       from group_members m
       join users u on u.internal_id = m.user_id
       where m.group_id = ?
       order by case when m.role = 'owner' then 0 else 1 end, lower(coalesce(u.username, m.user_id))`
    )
    .all(groupId) as { user_id: string; role: string; username: string | null }[];
  return {
    groupId,
    name,
    myRole,
    members: rows.flatMap((row) => {
      if (!isGroupRole(row.role)) {
        return [];
      }
      return [
        {
          userId: row.user_id,
          username: displayName(row.username, row.user_id),
          role: row.role,
        },
      ];
    }),
  };
}

export function createGroupInvite(
  groupId: string,
  fromId: string,
  toId: string
): CreateGroupInviteResult {
  if (fromId === toId) {
    return "self";
  }
  if (!getGroupName(groupId)) {
    return "not_found";
  }
  const fromRole = getMemberRole(groupId, fromId);
  if (!fromRole) {
    return "not_found";
  }
  if (fromRole !== "owner") {
    return "not_owner";
  }
  if (isBlockedEitherWay(fromId, toId)) {
    return "blocked";
  }
  if (getMemberRole(groupId, toId)) {
    return "already_member";
  }

  const existing = getDb()
    .prepare(`select id, status from group_invites where group_id = ? and to_id = ?`)
    .get(groupId, toId) as { id: string; status: string } | undefined;
  if (existing?.status === "pending") {
    return "already_pending";
  }

  const occupied = countGroupMembers(groupId) + countPendingGroupInvites(groupId);
  if (occupied >= GROUP_MEMBER_CAP) {
    return "full";
  }

  if (existing) {
    reopenGroupInvite(existing.id, fromId);
    return "reopened";
  }

  try {
    getDb()
      .prepare(
        `insert into group_invites (id, group_id, from_id, to_id, status) values (?, ?, ?, ?, 'pending')`
      )
      .run(randomUUID(), groupId, fromId, toId);
    return "created";
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.toLowerCase().includes("unique")) {
      throw error;
    }
    return "already_pending";
  }
}

export function getIncomingGroupInvites(userId: string): IncomingGroupInvite[] {
  const rows = getDb()
    .prepare(
      `select i.id, i.group_id, i.created_at, g.name as group_name, u.username as from_username, i.from_id
       from group_invites i
       join groups g on g.id = i.group_id
       join users u on u.internal_id = i.from_id
       where i.to_id = ? and i.status = 'pending'
       order by i.created_at desc`
    )
    .all(userId) as {
    id: string;
    group_id: string;
    created_at: string;
    group_name: string;
    from_username: string | null;
    from_id: string;
  }[];
  return rows.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    fromUsername: displayName(row.from_username, row.from_id),
    createdAt: row.created_at,
  }));
}

export function acceptGroupInvite(
  inviteId: string,
  userId: string
): AcceptGroupInviteResult {
  const row = getDb()
    .prepare(`select id, group_id, from_id, to_id, status from group_invites where id = ?`)
    .get(inviteId) as
    | { id: string; group_id: string; from_id: string; to_id: string; status: string }
    | undefined;
  if (!row || row.to_id !== userId) {
    return "not_found";
  }
  const name = getGroupName(row.group_id);
  if (!name) {
    return "not_found";
  }
  if (row.status !== "pending") {
    if (row.status === "accepted" && getMemberRole(row.group_id, userId)) {
      return { groupId: row.group_id, groupName: name, inviterId: row.from_id };
    }
    return "not_pending";
  }
  if (getMemberRole(row.group_id, userId)) {
    getDb()
      .prepare(
        `update group_invites set status = 'accepted', responded_at = datetime('now') where id = ?`
      )
      .run(inviteId);
    return { groupId: row.group_id, groupName: name, inviterId: row.from_id };
  }
  if (countGroupMembers(row.group_id) >= GROUP_MEMBER_CAP) {
    return "full";
  }

  return withTransaction(() => {
    getDb()
      .prepare(
        `update group_invites set status = 'accepted', responded_at = datetime('now') where id = ?`
      )
      .run(inviteId);
    getDb()
      .prepare(
        `insert or ignore into group_members (group_id, user_id, role) values (?, ?, 'member')`
      )
      .run(row.group_id, userId);
    return { groupId: row.group_id, groupName: name, inviterId: row.from_id };
  });
}

export function declineGroupInvite(
  inviteId: string,
  userId: string
): "ok" | "not_found" | "not_pending" {
  const row = getDb()
    .prepare(`select id, to_id, status from group_invites where id = ?`)
    .get(inviteId) as { id: string; to_id: string; status: string } | undefined;
  if (!row || row.to_id !== userId) {
    return "not_found";
  }
  if (row.status !== "pending") {
    return row.status === "declined" ? "ok" : "not_pending";
  }
  getDb()
    .prepare(
      `update group_invites set status = 'declined', responded_at = datetime('now') where id = ?`
    )
    .run(inviteId);
  return "ok";
}

export function promoteToOwner(
  groupId: string,
  actorId: string,
  targetId: string
): PromoteResult {
  if (!getGroupName(groupId)) {
    return "not_found";
  }
  const actorRole = getMemberRole(groupId, actorId);
  if (!actorRole) {
    return "not_found";
  }
  if (actorRole !== "owner") {
    return "not_owner";
  }
  const targetRole = getMemberRole(groupId, targetId);
  if (!targetRole) {
    return "not_member";
  }
  if (targetRole === "owner") {
    return "already_owner";
  }
  getDb()
    .prepare(`update group_members set role = 'owner' where group_id = ? and user_id = ?`)
    .run(groupId, targetId);
  return "ok";
}

export function removeMember(
  groupId: string,
  actorId: string,
  targetId: string
): RemoveMemberResult {
  if (actorId === targetId) {
    return "self";
  }
  if (!getGroupName(groupId)) {
    return "not_found";
  }
  const actorRole = getMemberRole(groupId, actorId);
  if (!actorRole) {
    return "not_found";
  }
  if (actorRole !== "owner") {
    return "not_owner";
  }
  const targetRole = getMemberRole(groupId, targetId);
  if (!targetRole) {
    return "not_member";
  }
  if (targetRole === "owner") {
    return "is_owner";
  }
  return withTransaction(() => {
    getDb()
      .prepare(`delete from group_members where group_id = ? and user_id = ?`)
      .run(groupId, targetId);
    getDb()
      .prepare(`delete from group_invites where group_id = ? and to_id = ?`)
      .run(groupId, targetId);
    return "ok";
  });
}

export function leaveGroup(
  groupId: string,
  userId: string,
  newOwnerId?: string | null
): LeaveGroupResult {
  return withTransaction(() => {
    const role = getMemberRole(groupId, userId);
    if (!role) {
      return "not_member";
    }

    const memberIds = getMemberIds(groupId);
    if (memberIds.length === 1) {
      deleteGroup(groupId);
      return "deleted";
    }

    if (role === "owner") {
      const ownerCount = getDb()
        .prepare(
          `select count(*) as n from group_members where group_id = ? and role = 'owner'`
        )
        .get(groupId) as { n: number };
      if (Number(ownerCount.n) === 1) {
        if (!newOwnerId) {
          return "needs_successor";
        }
        if (newOwnerId === userId) {
          return "invalid_successor";
        }
        const successorRole = getMemberRole(groupId, newOwnerId);
        if (!successorRole) {
          return "invalid_successor";
        }
        getDb()
          .prepare(`update group_members set role = 'owner' where group_id = ? and user_id = ?`)
          .run(groupId, newOwnerId);
      }
    }

    getDb()
      .prepare(`delete from group_members where group_id = ? and user_id = ?`)
      .run(groupId, userId);
    getDb()
      .prepare(`delete from group_invites where group_id = ? and to_id = ?`)
      .run(groupId, userId);
    return "ok";
  });
}
