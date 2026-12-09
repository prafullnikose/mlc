import { Router } from "express";
import { z } from "zod";
import {
  acceptGroupInvite,
  createGroup,
  createGroupInvite,
  declineGroupInvite,
  getGroup,
  getIncomingGroupInvites,
  getMemberIds,
  getUserByUsername,
  leaveGroup,
  listGroups,
  promoteToOwner,
  removeMember,
} from "../db";
import { notifyUser } from "../realtime";
import { requireAuth, type AuthedRequest } from "../session";
import { parseUsername, rateLimit } from "./contacts";

export const groupsRouter = Router();

const nameBody = z.object({
  name: z.string().min(1).max(80),
});

const usernameBody = z.object({
  username: z.string().min(1),
});

const leaveBody = z.object({
  newOwnerUsername: z.string().min(1).optional(),
});

function notifyGroupUpdate(
  groupId: string,
  extraUserIds: string[] = [],
  extra: { joinedUserId?: string; inviterId?: string } = {}
): void {
  const ids = new Set(getMemberIds(groupId));
  for (const extraId of extraUserIds) {
    ids.add(extraId);
  }
  for (const userId of ids) {
    notifyUser(userId, { type: "group_update", groupId, ...extra });
  }
}

groupsRouter.post("/groups", requireAuth, rateLimit(), (req, res) => {
  const parsed = nameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Group name is required (1–80 characters)." });
    return;
  }

  const name = parsed.data.name.trim();
  if (!name) {
    res.status(400).json({ error: "Group name is required (1–80 characters)." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const group = createGroup(userId, name);
  res.json(group);
});

groupsRouter.get("/groups", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  res.json({ groups: listGroups(userId) });
});

groupsRouter.get("/groups/invites/incoming", requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  res.json({ invites: getIncomingGroupInvites(userId) });
});

groupsRouter.post("/groups/invites/:inviteId/accept", requireAuth, (req, res) => {
  const inviteId = typeof req.params.inviteId === "string" ? req.params.inviteId.trim() : "";
  if (!inviteId) {
    res.status(400).json({ error: "Invite id is required." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = acceptGroupInvite(inviteId, userId);
  if (result === "not_found") {
    res.status(404).json({ error: "Invite not found." });
    return;
  }
  if (result === "not_pending") {
    res.status(409).json({ error: "This invite is no longer pending." });
    return;
  }
  if (result === "full") {
    res.status(409).json({ error: "This group is full." });
    return;
  }

  notifyGroupUpdate(result.groupId, [], { joinedUserId: userId, inviterId: result.inviterId });
  res.json(result);
});

groupsRouter.post("/groups/invites/:inviteId/decline", requireAuth, (req, res) => {
  const inviteId = typeof req.params.inviteId === "string" ? req.params.inviteId.trim() : "";
  if (!inviteId) {
    res.status(400).json({ error: "Invite id is required." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = declineGroupInvite(inviteId, userId);
  if (result === "not_found") {
    res.status(404).json({ error: "Invite not found." });
    return;
  }
  if (result === "not_pending") {
    res.status(409).json({ error: "This invite is no longer pending." });
    return;
  }

  res.json({ ok: true });
});

groupsRouter.get("/groups/:id", requireAuth, (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Group id is required." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const group = getGroup(id, userId);
  if (group === "not_member") {
    res.status(404).json({ error: "Group not found." });
    return;
  }
  res.json(group);
});

groupsRouter.post("/groups/:id/invites", requireAuth, rateLimit(), (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Group id is required." });
    return;
  }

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
    res.status(400).json({ error: "You can't invite yourself." });
    return;
  }

  const found = getUserByUsername(username.username);
  if (!found || !found.username) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const result = createGroupInvite(id, userId, found.internalId);
  if (result === "not_found") {
    res.status(404).json({ error: "Group not found." });
    return;
  }
  if (result === "blocked") {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }
  if (result === "not_owner") {
    res.status(403).json({ error: "Only owners can invite people." });
    return;
  }
  if (result === "self") {
    res.status(400).json({ error: "You can't invite yourself." });
    return;
  }
  if (result === "already_member") {
    res.status(409).json({ error: "That person is already in the group." });
    return;
  }
  if (result === "full") {
    res.status(409).json({ error: "This group is full." });
    return;
  }

  const group = getGroup(id, userId);
  const groupName = group === "not_member" ? "a group" : group.name;
  if (result === "created" || result === "reopened") {
    notifyUser(found.internalId, {
      type: "group_invite",
      groupId: id,
      groupName,
      fromUsername: profile.username,
    });
  }
  res.json({ ok: true, username: found.username, pending: true });
});

groupsRouter.post("/groups/:id/promote", requireAuth, rateLimit(), (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Group id is required." });
    return;
  }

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

  const found = getUserByUsername(username.username);
  if (!found) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = promoteToOwner(id, userId, found.internalId);
  if (result === "not_found") {
    res.status(404).json({ error: "Group not found." });
    return;
  }
  if (result === "not_owner") {
    res.status(403).json({ error: "Only owners can make someone an owner." });
    return;
  }
  if (result === "not_member") {
    res.status(404).json({ error: "That person is not in the group." });
    return;
  }

  notifyGroupUpdate(id);
  res.json({ ok: true });
});

groupsRouter.post("/groups/:id/remove", requireAuth, rateLimit(), (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Group id is required." });
    return;
  }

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

  const found = getUserByUsername(username.username);
  if (!found) {
    res.status(404).json({ error: "No account uses that username." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const memberIds = getMemberIds(id);
  const result = removeMember(id, userId, found.internalId);
  if (result === "not_found") {
    res.status(404).json({ error: "Group not found." });
    return;
  }
  if (result === "not_owner") {
    res.status(403).json({ error: "Only owners can remove members." });
    return;
  }
  if (result === "self") {
    res.status(400).json({ error: "Leave the group instead of removing yourself." });
    return;
  }
  if (result === "is_owner") {
    res.status(403).json({ error: "Owners can't be removed from the group." });
    return;
  }
  if (result === "not_member") {
    res.status(404).json({ error: "That person is not in the group." });
    return;
  }

  for (const memberId of memberIds) {
    notifyUser(memberId, { type: "group_update", groupId: id });
  }
  res.json({ ok: true });
});

groupsRouter.post("/groups/:id/leave", requireAuth, rateLimit(), (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    res.status(400).json({ error: "Group id is required." });
    return;
  }

  const parsed = leaveBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid leave request." });
    return;
  }

  let newOwnerId: string | undefined;
  if (parsed.data.newOwnerUsername) {
    const username = parseUsername(parsed.data.newOwnerUsername);
    if ("error" in username) {
      res.status(400).json({ error: username.error });
      return;
    }
    const found = getUserByUsername(username.username);
    if (!found) {
      res.status(400).json({ error: "Pick a current member to become owner." });
      return;
    }
    newOwnerId = found.internalId;
  }

  const { userId } = req as AuthedRequest;
  const memberIds = getMemberIds(id);
  const result = leaveGroup(id, userId, newOwnerId);
  if (result === "not_member") {
    res.status(404).json({ error: "Group not found." });
    return;
  }
  if (result === "needs_successor") {
    res.status(409).json({
      error: "Pick another member to become owner before you leave.",
      code: "needs_successor",
    });
    return;
  }
  if (result === "invalid_successor") {
    res.status(400).json({ error: "Pick a current member to become owner." });
    return;
  }

  for (const memberId of memberIds) {
    notifyUser(memberId, { type: "group_update", groupId: id });
  }
  res.json({ ok: true, deleted: result === "deleted" });
});
