import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_LANG, isSupportedLang } from "./languages";

const KEY = "prefs.lang";

export async function getPreferredLang(): Promise<string> {
  const stored = await AsyncStorage.getItem(KEY);
  if (stored && isSupportedLang(stored)) {
    return stored;
  }
  return DEFAULT_LANG;
}

export async function setPreferredLang(code: string): Promise<void> {
  if (!isSupportedLang(code)) {
    throw new Error(`Unsupported language: ${code}`);
  }
  await AsyncStorage.setItem(KEY, code);
}
