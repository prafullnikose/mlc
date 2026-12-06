import { Router } from "express";
import { isAppleConfigured, isGoogleConfigured } from "../config";
import { getIdentityEmail, listIdentities } from "../db";
import { requireAuth, type AuthedRequest } from "../session";

export const meRouter = Router();

meRouter.get("/me", requireAuth, (req, res) => {
  const { profile } = req as AuthedRequest;
  res.json({
    internalId: profile.internalId,
    username: profile.username,
    phoneE164: profile.phoneE164,
    googleEmail: getIdentityEmail(profile.internalId, "google"),
    linked: listIdentities(profile.internalId),
    configured: {
      google: isGoogleConfigured(),
      apple: isAppleConfigured(),
    },
  });
});
