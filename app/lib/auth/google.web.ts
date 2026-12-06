import { api } from "../api";
import { getApiUrl, GOOGLE_CONFIGURED } from "../config";
import { setToken } from "../session";

const GOOGLE_IN_USE =
  "This Google/Apple/phone is already used on another account. Sign in with it, or pick a different one.";

export async function startGoogleSignIn() {
  if (!GOOGLE_CONFIGURED) {
    throw new Error("Google is not configured.");
  }
  window.location.assign(`${getApiUrl()}/auth/google/start`);
}

export async function startGoogleLink() {
  if (!GOOGLE_CONFIGURED) {
    throw new Error("Google is not configured.");
  }
  const data = await api<{ url: string }>("/auth/google/link/start", { method: "POST" });
  window.location.assign(data.url);
}

export async function signOutGoogle(): Promise<void> {}

export async function completeGoogleSignIn(): Promise<{ linked: boolean }> {
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  const token = params.get("token");
  const error = params.get("error");
  const linked = params.get("linked") === "1";
  window.history.replaceState(null, "", window.location.pathname);

  if (error === "google_in_use") {
    throw new Error(GOOGLE_IN_USE);
  }
  if (linked) {
    return { linked: true };
  }
  if (error || !token) {
    throw new Error("Google sign-in was cancelled or failed.");
  }
  await setToken(token);
  return { linked: false };
}
