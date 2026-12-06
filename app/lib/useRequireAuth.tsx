import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { getMe } from "./api";
import { doesSessionExist } from "./session";
import type { Me } from "./types";
import { colors } from "./theme";

type Screen =
  | "home"
  | "username"
  | "connect"
  | "chat"
  | "find"
  | "requests"
  | "chats"
  | "blocked"
  | "settings"
  | "groups"
  | "group"
  | "group-members";

export function useRequireAuth(screen: Screen) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const signedIn = await doesSessionExist();
        if (!signedIn) {
          router.replace("/sign-in");
          return;
        }
        const profile = await getMe();
        if (cancelled) {
          return;
        }
        if (
          (screen === "home" ||
            screen === "chat" ||
            screen === "find" ||
            screen === "requests" ||
            screen === "chats" ||
            screen === "blocked" ||
            screen === "settings" ||
            screen === "groups" ||
            screen === "group" ||
            screen === "group-members") &&
          !profile.username
        ) {
          router.replace("/connect");
          return;
        }
        if ((screen === "username" || screen === "connect") && profile.username) {
          router.replace("/home");
          return;
        }
        setMe(profile);
        setReady(true);
      } catch {
        if (!cancelled) {
          router.replace("/sign-in");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [router, screen]);

  async function refresh() {
    const profile = await getMe();
    setMe(profile);
    return profile;
  }

  return { me, ready, refresh };
}

export function AuthLoading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.muted}>Checking session…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  muted: {
    color: colors.muted,
  },
});
