import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { completeAppleSignIn } from "../../../lib/auth/apple";
import { useTheme } from "../../../lib/theme";

export default function AppleCallbackScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await completeAppleSignIn();
        if (!cancelled) {
          router.replace("/");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Apple sign-in failed.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View style={[styles.center, { backgroundColor: colors.bg }]}>
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
      ) : (
        <>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.muted }}>Finishing Apple sign-in…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  error: {
    textAlign: "center",
  },
});
