import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { getDb, getUserById, type Profile } from "./db";

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function secretsEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function createSession(userId: string): string {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_MS;
  getDb()
    .prepare(`insert into sessions (token_hash, user_id, expires_at) values (?, ?, ?)`)
    .run(hashSecret(token), userId, expiresAt);
  return token;
}

export function deleteSession(token: string): void {
  getDb().prepare(`delete from sessions where token_hash = ?`).run(hashSecret(token));
}

export function userIdFromToken(token: string): string | null {
  const row = getDb()
    .prepare(`select user_id, expires_at from sessions where token_hash = ?`)
    .get(hashSecret(token)) as { user_id: string; expires_at: number } | undefined;
  if (!row) {
    return null;
  }
  if (row.expires_at < Date.now()) {
    getDb().prepare(`delete from sessions where token_hash = ?`).run(hashSecret(token));
    return null;
  }
  return row.user_id;
}

export function readBearer(req: Request): string | null {
  const header = req.header("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  return header.slice(7).trim() || null;
}

export type AuthedRequest = Request & { userId: string; profile: Profile };

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = readBearer(req);
  if (!token) {
    res.status(401).json({ error: "Sign in required." });
    return;
  }
  const userId = userIdFromToken(token);
  if (!userId) {
    res.status(401).json({ error: "Session expired. Sign in again." });
    return;
  }
  const profile = getUserById(userId);
  if (!profile) {
    res.status(401).json({ error: "User not found." });
    return;
  }
  (req as AuthedRequest).userId = userId;
  (req as AuthedRequest).profile = profile;
  next();
}
