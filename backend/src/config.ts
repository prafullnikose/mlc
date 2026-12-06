import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

export const config = {
  port: Number(process.env.PORT ?? 3001),
  apiDomain: process.env.API_DOMAIN ?? "http://localhost:3001",
  websiteDomain: process.env.WEBSITE_DOMAIN ?? "http://localhost:8081",
  sqlitePath: process.env.SQLITE_PATH ?? path.resolve(__dirname, "../data/app.sqlite"),
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
  },
  apple: {
    clientId: process.env.APPLE_CLIENT_ID ?? "",
    keyId: process.env.APPLE_KEY_ID ?? "",
    teamId: process.env.APPLE_TEAM_ID ?? "",
    privateKey: (process.env.APPLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
  },
  smsProvider: (process.env.SMS_PROVIDER ?? "console").toLowerCase(),
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID ?? "",
    authToken: process.env.TWILIO_AUTH_TOKEN ?? "",
    fromNumber: process.env.TWILIO_FROM_NUMBER ?? "",
  },
};

export function isGoogleConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret);
}

export function isAppleConfigured(): boolean {
  return Boolean(
    config.apple.clientId &&
      config.apple.keyId &&
      config.apple.teamId &&
      config.apple.privateKey
  );
}

export function isTwilioConfigured(): boolean {
  return Boolean(
    config.twilio.accountSid && config.twilio.authToken && config.twilio.fromNumber
  );
}
