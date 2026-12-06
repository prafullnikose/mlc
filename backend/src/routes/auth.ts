import { randomBytes, randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config, isGoogleConfigured } from "../config";
import {
  createPhoneCode,
  findOrCreateUserForIdentity,
  IDENTITY_IN_USE,
  linkIdentity,
  takePhoneCode,
} from "../db";
import {
  googleAuthorizeUrl,
  googleRedirectUri,
  exchangeGoogleCode,
} from "../google";
import {
  createSession,
  deleteSession,
  hashSecret,
  readBearer,
  requireAuth,
  secretsEqual,
  userIdFromToken,
  type AuthedRequest,
} from "../session";
import { sendSms } from "../sms";

export const authRouter = Router();

type OAuthState = {
  expiresAt: number;
  mode: "login" | "link";
  userId?: string;
};

const oauthStates = new Map<string, OAuthState>();
const STATE_MS = 10 * 60 * 1000;
const OTP_MS = 5 * 60 * 1000;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

function pruneStates(): void {
  const now = Date.now();
  for (const [state, stored] of oauthStates) {
    if (stored.expiresAt < now) {
      oauthStates.delete(state);
    }
  }
}

function websiteRedirect(hash: string): string {
  return `${config.websiteDomain}/auth/callback/google#${hash}`;
}

authRouter.get("/auth/google/start", (_req, res) => {
  if (!isGoogleConfigured()) {
    res.redirect(websiteRedirect("error=google_not_configured"));
    return;
  }
  pruneStates();
  const state = randomBytes(16).toString("hex");
  oauthStates.set(state, { expiresAt: Date.now() + STATE_MS, mode: "login" });
  res.redirect(googleAuthorizeUrl(state));
});

authRouter.post("/auth/google/link/start", requireAuth, (req, res) => {
  if (!isGoogleConfigured()) {
    res.status(400).json({ error: "Google is not configured." });
    return;
  }
  pruneStates();
  const state = randomBytes(16).toString("hex");
  const { userId } = req as AuthedRequest;
  oauthStates.set(state, {
    expiresAt: Date.now() + STATE_MS,
    mode: "link",
    userId,
  });
  res.json({ url: googleAuthorizeUrl(state) });
});

authRouter.get("/auth/google/callback", async (req, res) => {
  try {
    const error = typeof req.query.error === "string" ? req.query.error : "";
    if (error) {
      res.redirect(websiteRedirect("error=cancelled"));
      return;
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const stored = oauthStates.get(state);
    oauthStates.delete(state);
    if (!code || !stored || stored.expiresAt < Date.now()) {
      res.redirect(websiteRedirect("error=invalid_state"));
      return;
    }

    const google = await exchangeGoogleCode(code, googleRedirectUri());
    if (stored.mode === "link" && stored.userId) {
      const result = linkIdentity(stored.userId, "google", google.sub, google.email);
      if (result === "taken") {
        res.redirect(websiteRedirect("error=google_in_use"));
        return;
      }
      res.redirect(websiteRedirect("linked=1"));
      return;
    }

    const user = findOrCreateUserForIdentity("google", google.sub, null, google.email);
    const token = createSession(user.internalId);
    res.redirect(websiteRedirect(`token=${encodeURIComponent(token)}`));
  } catch (err) {
    console.error(err);
    res.redirect(websiteRedirect("error=exchange_failed"));
  }
});

authRouter.post("/auth/google/native", async (req, res) => {
  const parsed = z
    .object({
      code: z.string().min(1),
      intent: z.enum(["link"]).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "code is required" });
    return;
  }
  if (!isGoogleConfigured()) {
    res.status(400).json({ error: "Google is not configured." });
    return;
  }

  try {
    const google = await exchangeGoogleCode(parsed.data.code);
    if (parsed.data.intent === "link") {
      const token = readBearer(req);
      const userId = token ? userIdFromToken(token) : null;
      if (!userId) {
        res.status(401).json({ error: "Sign in required." });
        return;
      }
      const result = linkIdentity(userId, "google", google.sub, google.email);
      if (result === "taken") {
        res.status(409).json({ error: IDENTITY_IN_USE });
        return;
      }
      res.json({ ok: true });
      return;
    }

    const user = findOrCreateUserForIdentity("google", google.sub, null, google.email);
    res.json({ token: createSession(user.internalId) });
  } catch (err) {
    console.error(err);
    res.status(401).json({ error: "Google sign-in failed." });
  }
});

authRouter.post("/auth/phone/send", async (req, res) => {
  const parsed = z.object({ phoneNumber: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "phoneNumber is required" });
    return;
  }

  const phoneNumber = parsed.data.phoneNumber.trim();
  if (!PHONE_RE.test(phoneNumber)) {
    res.status(400).json({ error: "Enter a valid phone number with country code." });
    return;
  }

  const code = String(randomInt(100000, 1000000));
  const challengeId = createPhoneCode(phoneNumber, hashSecret(code), Date.now() + OTP_MS);
  try {
    await sendSms({ phoneNumber, userInputCode: code });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not send the code." });
    return;
  }
  res.json({ challengeId });
});

authRouter.post("/auth/phone/verify", (req, res) => {
  const parsed = z
    .object({
      challengeId: z.string().min(1),
      userInputCode: z.string().min(1),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "challengeId and userInputCode are required" });
    return;
  }

  const stored = takePhoneCode(parsed.data.challengeId);
  if (!stored) {
    res.status(400).json({ error: "That code expired. Request a new one." });
    return;
  }
  if (stored.expiresAt < Date.now()) {
    res.status(400).json({ error: "That code expired. Request a new one." });
    return;
  }
  if (!secretsEqual(stored.codeHash, hashSecret(parsed.data.userInputCode.trim()))) {
    res.status(400).json({ error: "That code is incorrect." });
    return;
  }

  const user = findOrCreateUserForIdentity("phone", stored.phoneE164, stored.phoneE164);
  res.json({ token: createSession(user.internalId) });
});

authRouter.post("/auth/phone/link", requireAuth, (req, res) => {
  const parsed = z
    .object({
      challengeId: z.string().min(1),
      userInputCode: z.string().min(1),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "challengeId and userInputCode are required" });
    return;
  }

  const stored = takePhoneCode(parsed.data.challengeId);
  if (!stored) {
    res.status(400).json({ error: "That code expired. Request a new one." });
    return;
  }
  if (stored.expiresAt < Date.now()) {
    res.status(400).json({ error: "That code expired. Request a new one." });
    return;
  }
  if (!secretsEqual(stored.codeHash, hashSecret(parsed.data.userInputCode.trim()))) {
    res.status(400).json({ error: "That code is incorrect." });
    return;
  }

  const { userId } = req as AuthedRequest;
  const result = linkIdentity(userId, "phone", stored.phoneE164);
  if (result === "taken") {
    res.status(409).json({ error: IDENTITY_IN_USE });
    return;
  }
  res.json({ ok: true, phoneE164: stored.phoneE164 });
});

authRouter.post("/auth/signout", (req, res) => {
  const token = readBearer(req);
  if (token) {
    deleteSession(token);
  }
  res.json({ ok: true });
});
