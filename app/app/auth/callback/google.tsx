import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { getMe } from "../../../lib/api";
import { completeGoogleSignIn } from "../../../lib/auth/google";
import { doesSessionExist } from "../../../lib/session";
import { colors } from "../../../lib/theme";

export default function GoogleCallbackScreen() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await completeGoogleSignIn();
        if (cancelled) {
          return;
        }
        if (result.linked) {
          const me = await getMe();
          router.replace(me.username ? "/home" : "/connect");
          return;
        }
        router.replace("/");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Google sign-in failed.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View style={styles.center}>
      {error ? (
        <>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue"
            onPress={async () => {
              const signedIn = await doesSessionExist();
              router.replace(signedIn ? "/" : "/sign-in");
            }}
          >
            <Text style={styles.continue}>Continue</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>Finishing Google sign-in…</Text>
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
  muted: {
    color: colors.muted,
  },
  error: {
    color: colors.danger,
    textAlign: "center",
  },
  continue: {
    color: colors.accent,
    fontWeight: "700",
    marginTop: 8,
  },
});
