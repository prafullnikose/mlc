import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import {
  acceptRequest,
  blockUser,
  blockUserByRequest,
  createRequest,
  declineRequest,
  endFriendship,
  getChatId,
  getIncomingRequests,
  getUserByUsername,
  isBlockedEitherWay,
  listBlocked,
  listChats,
  relationBetween,
  unblockUser,
} from "../db";
import { notifyUser } from "../realtime";
import { requireAuth, type AuthedRequest } from "../session";
import { normalizeUsername, validateUsername } from "../username";

export const contactsRouter = Router();

const usernameBody = z.object({
  username: z.string().min(1),
});

const WINDOW_MS = 60_000;
const SEARCH_LIMIT = 20;
const hits = new Map<string, number[]>();

function allow(userId: string, limit: number): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}

export function rateLimit(limit = SEARCH_LIMIT) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { userId } = req as AuthedRequest;
    if (!allow(userId, limit)) {
      res.status(429).json({ error: "Too many attempts. Try again in a minute." });
      return;
    }
    next();
  };
}

export function parseUsername(raw: string): { username: string } | { error: string } {
  const username = normalizeUsername(raw.replace(/^@+/, ""));
  const invalid = validateUsername(username);
  if (invalid) {
    return { error: invalid };
  }
  return { username };
}

contactsRouter.post("/contacts/search", requireAuth, rateLimit(), (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = parseUsername(parsed.data.username);
  if ("error" in username) {
    res.status(400).json({ error: username.error });
    return;
  }

  const { userId, profile } = req as AuthedRequest;
  if (profile.username && profile.username.toLowerCase() === username.username.toLowerCase()) {
    res.status(400).json({ error: "You can't send a request to yourself." });
    return;
  }

  const found = getUserByUsername(username.username);
  if (!found || !found.username || isBlockedEitherWay(userId, found.internalId)) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const relation = relationBetween(userId, found.internalId);
  res.json({
    username: found.username,
    relation,
    ...(relation === "connected"
      ? { peerId: found.internalId, chatId: getChatId(userId, found.internalId) ?? undefined }
      : {}),
  });
});

contactsRouter.post("/contacts/requests", requireAuth, rateLimit(), (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = parseUsername(parsed.data.username);
  if ("error" in username) {
    res.status(400).json({ error: username.error });
    return;
  }

  const { userId, profile } = req as AuthedRequest;
  if (profile.username && profile.username.toLowerCase() === username.username.toLowerCase()) {
    res.status(400).json({ error: "You can't send a request to yourself." });
    return;
  }

  const found = getUserByUsername(username.username);
  if (!found || !found.username) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const result = createRequest(userId, found.internalId);
  if (result.relation === "blocked") {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }
  if (result.relation === "connected") {
    notifyUser(found.internalId, {
      type: "chat_opened",
      peerUsername: profile.username,
      peerId: userId,
      chatId: result.chatId,
    });
    notifyUser(userId, {
      type: "chat_opened",
      peerUsername: found.username,
      peerId: found.internalId,
      chatId: result.chatId,
    });
    res.json({
      relation: "connected",
      username: found.username,
      peerId: found.internalId,
      chatId: result.chatId,
    });
    return;
  }

  if (result.created) {
    notifyUser(found.internalId, { type: "request", fromUsername: profile.username });
  }
  res.json({
    relation: "outgoing_pending",
    username: found.username,
  });
});

contactsRouter.get("/contacts/requests/incoming", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const requests = getIncomingRequests(userId).map((item) => ({
    id: item.id,
    fromUsername: item.fromUsername,
    createdAt: item.createdAt,
  }));
  res.json({ requests });
});

contactsRouter.post("/contacts/requests/:id/accept", requireAuth, (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Request id is required." });
    return;
  }

  const { userId, profile } = req as AuthedRequest;
  const result = acceptRequest(id, userId);
  if (result === "not_found") {
    res.status(404).json({ error: "Request not found." });
    return;
  }
  if (result === "not_pending") {
    res.status(409).json({ error: "This request is no longer pending." });
    return;
  }

  notifyUser(result.peerId, {
    type: "chat_opened",
    peerUsername: profile.username,
    peerId: userId,
    chatId: result.chatId,
  });
  res.json(result);
});

contactsRouter.post("/contacts/requests/:id/decline", requireAuth, (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Request id is required." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = declineRequest(id, userId);
  if (result === "not_found") {
    res.status(404).json({ error: "Request not found." });
    return;
  }
  if (result === "not_pending") {
    res.status(409).json({ error: "This request is no longer pending." });
    return;
  }

  res.json({ ok: true });
});

contactsRouter.get("/chats", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  res.json({ chats: listChats(userId) });
});

const blockBody = z.object({
  username: z.string().min(1).optional(),
  requestId: z.string().min(1).optional(),
});

contactsRouter.post("/contacts/block", requireAuth, rateLimit(), (req, res) => {
  const parsed = blockBody.safeParse(req.body);
  if (!parsed.success || (!parsed.data.username && !parsed.data.requestId)) {
    res.status(400).json({ error: "username or requestId is required" });
    return;
  }

  const { userId } = req as AuthedRequest;
  let result: "ok" | "self" | "not_found";

  if (parsed.data.requestId) {
    result = blockUserByRequest(userId, parsed.data.requestId);
  } else {
    const username = parseUsername(parsed.data.username ?? "");
    if ("error" in username) {
      res.status(400).json({ error: username.error });
      return;
    }
    const found = getUserByUsername(username.username);
    if (!found) {
      res.status(404).json({ error: "No account uses that username." });
      return;
    }
    result = blockUser(userId, found.internalId);
  }

  if (result === "self") {
    res.status(400).json({ error: "You can't block yourself." });
    return;
  }
  if (result === "not_found") {
    res.status(404).json({ error: "Request not found." });
    return;
  }

  res.json({ ok: true });
});

contactsRouter.post("/contacts/unblock", requireAuth, rateLimit(), (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = parseUsername(parsed.data.username);
  if ("error" in username) {
    res.status(400).json({ error: username.error });
    return;
  }

  const { userId } = req as AuthedRequest;
  const found = getUserByUsername(username.username);
  if (!found) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const result = unblockUser(userId, found.internalId);
  if (result === "not_found") {
    res.status(404).json({ error: "That account is not blocked." });
    return;
  }

  res.json({ ok: true });
});

contactsRouter.get("/contacts/blocked", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  res.json({ users: listBlocked(userId) });
});

contactsRouter.post("/contacts/unfriend", requireAuth, rateLimit(), (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = parseUsername(parsed.data.username);
  if ("error" in username) {
    res.status(400).json({ error: username.error });
    return;
  }

  const { userId } = req as AuthedRequest;
  const found = getUserByUsername(username.username);
  if (!found) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const result = endFriendship(userId, found.internalId);
  if (result === "self") {
    res.status(400).json({ error: "You can't remove yourself." });
    return;
  }
  if (result === "not_found") {
    res.status(404).json({ error: "No chat with that account." });
    return;
  }

  res.json({ ok: true });
});
