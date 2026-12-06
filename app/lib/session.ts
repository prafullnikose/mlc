import * as SecureStore from "expo-secure-store";
import { getApiUrl } from "./config";

const KEY = "mchat.session";

export function initAuth() {}

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY);
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, token);
}

export async function clearToken(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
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
