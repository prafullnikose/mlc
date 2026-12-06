import Constants from "expo-constants";
import { Platform } from "react-native";

const fromEnv = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

function metroHostCandidates(): string[] {
  const extras = Constants as {
    expoGoConfig?: { debuggerHost?: string | null };
    linkingUri?: string;
  };
  return [
    Constants.expoConfig?.hostUri,
    extras.expoGoConfig?.debuggerHost,
    extras.linkingUri,
  ].filter((value): value is string => Boolean(value));
}

function apiUrlFromMetroHost(): string | null {
  if (Platform.OS === "web") {
    return null;
  }
  for (const raw of metroHostCandidates()) {
    const match = raw.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
    if (match) {
      return `http://${match[1]}:3001`;
    }
  }
  return null;
}

export function getApiUrl(): string {
  return apiUrlFromMetroHost() ?? fromEnv;
}

export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
export const APPLE_CONFIGURED = Boolean(process.env.EXPO_PUBLIC_APPLE_CLIENT_ID);
export const GOOGLE_CONFIGURED = Boolean(GOOGLE_WEB_CLIENT_ID);
