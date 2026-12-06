import { config, isGoogleConfigured } from "./config";

export const GOOGLE_CALLBACK_PATH = "/auth/google/callback";

export function googleRedirectUri(): string {
  return `${config.apiDomain}${GOOGLE_CALLBACK_PATH}`;
}

export function googleAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "offline",
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export type GoogleProfile = {
  sub: string;
  email: string | null;
};

export async function exchangeGoogleCode(
  code: string,
  redirectUri?: string
): Promise<GoogleProfile> {
  if (!isGoogleConfigured()) {
    throw new Error("Google is not configured.");
  }

  const body = new URLSearchParams({
    code,
    client_id: config.google.clientId,
    client_secret: config.google.clientSecret,
    grant_type: "authorization_code",
  });
  if (redirectUri) {
    body.set("redirect_uri", redirectUri);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokens.access_token) {
    throw new Error(tokens.error_description ?? "Google code exchange failed.");
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const user = (await userRes.json()) as { sub?: string; email?: string };
  if (!userRes.ok || !user.sub) {
    throw new Error("Google did not return a user id.");
  }
  return { sub: user.sub, email: user.email?.trim() || null };
}
