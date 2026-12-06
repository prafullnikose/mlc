import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { startAppleSignIn } from "../lib/auth/apple";
import { startGoogleSignIn } from "../lib/auth/google";
import { APPLE_CONFIGURED, GOOGLE_CONFIGURED } from "../lib/config";
import { colors, webText } from "../lib/theme";

export default function SignInScreen() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);

  async function afterSocial() {
    router.replace("/");
  }

  async function onGoogle() {
    setError(null);
    setBusy("google");
    try {
      await startGoogleSignIn();
      await afterSocial();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onApple() {
    setError(null);
    setBusy("apple");
    try {
      await startAppleSignIn();
      await afterSocial();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Apple sign-in failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.page}>
      <Text style={[styles.title, webText]}>Multilingual Chat</Text>
      <Text style={[styles.subtitle, webText]}>Sign in to choose a username. Chat comes later.</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        style={[styles.button, !GOOGLE_CONFIGURED && styles.buttonDisabled]}
        disabled={!GOOGLE_CONFIGURED || busy !== null}
        onPress={onGoogle}
      >
        <Text style={[styles.buttonText, webText]}>
          {busy === "google" ? "Opening Google…" : "Continue with Google"}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Apple"
        style={[styles.button, styles.secondary, !APPLE_CONFIGURED && styles.buttonDisabled]}
        disabled={!APPLE_CONFIGURED || busy !== null}
        onPress={onApple}
      >
        <Text style={[styles.buttonText, styles.secondaryText, webText]}>
          {APPLE_CONFIGURED ? "Continue with Apple" : "Continue with Apple (not configured)"}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with phone"
        style={[styles.button, styles.ghost]}
        disabled={busy !== null}
        onPress={() => router.push("/phone")}
      >
        <Text style={[styles.buttonText, styles.ghostText, webText]}>
          Continue with phone (optional)
        </Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    padding: 24,
    gap: 12,
    justifyContent: "center",
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.muted,
    marginBottom: 16,
    fontSize: 16,
    lineHeight: 22,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: colors.accentText,
    fontWeight: "700",
    fontSize: 16,
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: {
    color: colors.text,
  },
  ghost: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.border,
  },
  ghostText: {
    color: colors.text,
  },
  error: {
    color: colors.danger,
    marginTop: 8,
  },
});
