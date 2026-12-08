import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { PrimaryButton, SecondaryButton } from "../components/ui/Buttons";
import { Logo } from "../components/ui/Logo";
import { Screen } from "../components/ui/Screen";
import { ErrorText } from "../components/ui/TextField";
import { startAppleSignIn } from "../lib/auth/apple";
import { startGoogleSignIn } from "../lib/auth/google";
import { APPLE_CONFIGURED, GOOGLE_CONFIGURED } from "../lib/config";
import { useTheme, webText } from "../lib/theme";

export default function SignInScreen() {
  const router = useRouter();
  const colors = useTheme();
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
    <Screen scroll contentStyle={styles.content}>
      <View style={styles.hero}>
        <Logo size={120} />
        <Text style={[styles.title, { color: colors.text }, webText]}>Welcome to Multilingual Chat</Text>
        <Text style={[styles.subtitle, { color: colors.muted }, webText]}>
          Chat with anyone in your own language. Messages are translated on your phone.
        </Text>
      </View>

      <View style={styles.actions}>
        <PrimaryButton
          label={busy === "google" ? "Opening Google…" : "Continue with Google"}
          accessibilityLabel="Continue with Google"
          disabled={!GOOGLE_CONFIGURED || busy !== null}
          onPress={() => {
            void onGoogle();
          }}
        />
        <SecondaryButton
          label={APPLE_CONFIGURED ? "Continue with Apple" : "Continue with Apple (not configured)"}
          accessibilityLabel="Continue with Apple"
          disabled={!APPLE_CONFIGURED || busy !== null}
          onPress={() => {
            void onApple();
          }}
        />
        <SecondaryButton
          label="Continue with phone"
          accessibilityLabel="Continue with phone"
          disabled={busy !== null}
          onPress={() => router.push("/phone")}
        />
        <ErrorText>{error}</ErrorText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingVertical: 48,
    gap: 32,
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
  },
  actions: {
    gap: 12,
  },
});
