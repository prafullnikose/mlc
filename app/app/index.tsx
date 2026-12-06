import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { getMe } from "../lib/api";
import { doesSessionExist } from "../lib/session";
import { colors } from "../lib/theme";

export default function GateScreen() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const timeout = setTimeout(() => {
      if (!cancelled) {
        router.replace("/sign-in");
      }
    }, 4000);

    (async () => {
      try {
        const signedIn = await doesSessionExist();
        if (!signedIn) {
          if (!cancelled) {
            router.replace("/sign-in");
          }
          return;
        }
        const me = await getMe();
        if (!cancelled) {
          router.replace(me.username ? "/home" : "/connect");
        }
      } catch {
        if (!cancelled) {
          router.replace("/sign-in");
        }
      } finally {
        clearTimeout(timeout);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [router]);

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
