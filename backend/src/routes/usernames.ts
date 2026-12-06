import { Router } from "express";
import { z } from "zod";
import { claimUsername, isUsernameTaken } from "../db";
import { requireAuth, type AuthedRequest } from "../session";
import {
  generateUsernames,
  normalizeUsername,
  SEED_ERROR,
  suggestAlternates,
  validateUsername,
} from "../username";

export const usernamesRouter = Router();

const usernameBody = z.object({
  username: z.string().min(1),
});

usernamesRouter.post("/usernames/check", requireAuth, async (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = normalizeUsername(parsed.data.username);
  const invalid = validateUsername(username);
  if (invalid) {
    res.status(400).json({ error: invalid });
    return;
  }

  const taken = isUsernameTaken(username);
  if (!taken) {
    res.json({ available: true, username });
    return;
  }

  const suggestions = await suggestAlternates(username);
  res.json({ available: false, username, suggestions });
});

usernamesRouter.post("/usernames/generate", requireAuth, async (req, res) => {
  const parsed = z.object({ seed: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a name or nickname first." });
    return;
  }

  try {
    const usernames = await generateUsernames(parsed.data.seed, 5);
    if (usernames.length === 0) {
      res.status(400).json({
        error: "Could not generate usernames from that name. Try a different one.",
      });
      return;
    }
    res.json({ usernames });
  } catch (err) {
    const message = err instanceof Error ? err.message : SEED_ERROR;
    res.status(400).json({ error: message });
  }
});

usernamesRouter.post("/usernames/claim", requireAuth, async (req, res) => {
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "username is required" });
    return;
  }

  const username = normalizeUsername(parsed.data.username);
  const invalid = validateUsername(username);
  if (invalid) {
    res.status(400).json({ error: invalid });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = claimUsername(userId, username);
  if (result === "taken") {
    const suggestions = await suggestAlternates(username);
    res.status(409).json({ error: "That username is taken.", suggestions });
    return;
  }
  if (result === "already_set") {
    res.status(409).json({ error: "A username is already set for this account." });
    return;
  }

  res.json({
    internalId: result.internalId,
    username: result.username,
  });
});
