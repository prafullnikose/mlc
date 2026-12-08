import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Logo } from "../components/ui/Logo";
import { getMe } from "../lib/api";
import { doesSessionExist } from "../lib/session";
import { useTheme } from "../lib/theme";

export default function GateScreen() {
  const router = useRouter();
  const colors = useTheme();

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
    <View style={[styles.center, { backgroundColor: colors.bg }]}>
      <Logo size={96} />
      <Text style={[styles.name, { color: colors.text }]}>Multilingual Chat</Text>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  name: {
    fontSize: 22,
    fontWeight: "700",
  },
});
