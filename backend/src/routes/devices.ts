import { Router } from "express";
import { z } from "zod";
import { listUserDevices, registerDevice, sharesContext } from "../db";
import { requireAuth, type AuthedRequest } from "../session";

export const devicesRouter = Router();

// Only PUBLIC keys are accepted here. Private keys never leave the device.
const registerBody = z.object({
  deviceId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  publicKey: z.string().regex(/^[0-9a-fA-F]{32,256}$/),
});

devicesRouter.post("/devices/register", requireAuth, (req, res) => {
  const parsed = registerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "deviceId and a hex publicKey are required." });
    return;
  }
  const { userId } = req as AuthedRequest;
  const result = registerDevice(
    parsed.data.deviceId,
    userId,
    parsed.data.publicKey.toLowerCase()
  );
  if (result === "taken") {
    res.status(409).json({ error: "That device is registered to another account." });
    return;
  }
  res.json({ ok: true });
});

devicesRouter.get("/devices/:userId", requireAuth, (req, res) => {
  const target = typeof req.params.userId === "string" ? req.params.userId.trim() : "";
  if (!target) {
    res.status(400).json({ error: "User id is required." });
    return;
  }
  const { userId } = req as AuthedRequest;
  // Public keys are only shared with people you already have a chat or a group with.
  if (!sharesContext(userId, target)) {
    res.status(404).json({ error: "No devices found." });
    return;
  }
  const devices = listUserDevices(target).map((d) => ({
    deviceId: d.deviceId,
    publicKey: d.publicKey,
    lastSeen: d.lastSeen,
  }));
  res.json({ devices });
});
