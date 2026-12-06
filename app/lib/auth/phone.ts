import { api } from "../api";
import { setToken } from "../session";

export function toE164(input: string): string {
  const trimmed = input.trim().replace(/[\s-]/g, "");
  if (trimmed.startsWith("+")) {
    return trimmed;
  }
  if (/^[6-9]\d{9}$/.test(trimmed)) {
    return `+91${trimmed}`;
  }
  throw new Error("Enter a phone number with country code, e.g. +9198XXXXXXXX.");
}

export async function sendPhoneCode(phoneNumber: string) {
  const data = await api<{ challengeId: string }>("/auth/phone/send", {
    method: "POST",
    body: JSON.stringify({ phoneNumber }),
  });
  return { challengeId: data.challengeId };
}

export async function consumePhoneCode(input: {
  challengeId: string;
  userInputCode: string;
}) {
  const data = await api<{ token: string }>("/auth/phone/verify", {
    method: "POST",
    body: JSON.stringify(input),
  });
  await setToken(data.token);
}

export async function linkPhoneCode(input: {
  challengeId: string;
  userInputCode: string;
}) {
  await api<{ ok: true; phoneE164: string }>("/auth/phone/link", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
