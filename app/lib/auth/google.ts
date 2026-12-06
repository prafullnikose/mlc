import { getApiUrl, GOOGLE_CONFIGURED, GOOGLE_WEB_CLIENT_ID } from "../config";
import { getToken, setToken } from "../session";

type NativeGoogle = {
  configure: (opts: { webClientId: string; offlineAccess: boolean }) => void;
  hasPlayServices: (opts: { showPlayServicesUpdateDialog: boolean }) => Promise<unknown>;
  signIn: () => Promise<{ data?: { serverAuthCode?: string | null }; serverAuthCode?: string | null }>;
  signOut: () => Promise<unknown>;
};

function loadNativeGoogle(): NativeGoogle {
  // Lazy so Expo Go can open the sign-in screen. The native module is not in Expo Go.
  return require("@react-native-google-signin/google-signin").GoogleSignin as NativeGoogle;
}

export async function startGoogleSignIn() {
  const code = await nativeGoogleCode();
  const res = await fetch(`${getApiUrl()}/auth/google/native`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error ?? "Google sign-in failed.");
  }
  await setToken(data.token);
}

async function nativeGoogleCode(): Promise<string> {
  if (!GOOGLE_CONFIGURED) {
    throw new Error("Google is not configured.");
  }

  let GoogleSignin: NativeGoogle;
  try {
    GoogleSignin = loadNativeGoogle();
  } catch {
    throw new Error("Google sign-in needs a debug APK. In Expo Go, use Continue with phone.");
  }

  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    offlineAccess: true,
  });

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  const code =
    "data" in response && response.data
      ? response.data.serverAuthCode
      : (response as { serverAuthCode?: string }).serverAuthCode;

  if (!code) {
    throw new Error(
      "Google did not return a server auth code. Create an Android OAuth client with package com.multilingualchat.app and this computer's debug SHA-1."
    );
  }
  return code;
}

export async function startGoogleLink() {
  const code = await nativeGoogleCode();
  const token = await getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${getApiUrl()}/auth/google/native`, {
    method: "POST",
    headers,
    body: JSON.stringify({ code, intent: "link" }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? "Could not link Google.");
  }
}

export async function signOutGoogle(): Promise<void> {
  if (!GOOGLE_CONFIGURED) {
    return;
  }
  try {
    const GoogleSignin = loadNativeGoogle();
    GoogleSignin.configure({
      webClientId: GOOGLE_WEB_CLIENT_ID,
      offlineAccess: true,
    });
    await GoogleSignin.signOut();
  } catch {
    // Ignore if Play Services was never configured in this session.
  }
}

export async function completeGoogleSignIn(): Promise<{ linked: boolean }> {
  return { linked: false };
}
