import { getApiUrl } from "./config";

const KEY = "mchat.session";

export function initAuth() {}

export async function getToken(): Promise<string | null> {
  return sessionStorage.getItem(KEY);
}

export async function setToken(token: string): Promise<void> {
  sessionStorage.setItem(KEY, token);
}

export async function clearToken(): Promise<void> {
  sessionStorage.removeItem(KEY);
}

export async function doesSessionExist(): Promise<boolean> {
  return Boolean(await getToken());
}

export async function signOut(): Promise<void> {
  const token = await getToken();
  if (token) {
    await fetch(`${getApiUrl()}/auth/signout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
  await clearToken();
}
