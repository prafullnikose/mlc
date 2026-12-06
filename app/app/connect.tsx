import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { PhoneLinkForm } from "../components/PhoneLinkForm";
import { startGoogleLink } from "../lib/auth/google";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";

export default function ConnectScreen() {
  const router = useRouter();
  const { me, ready } = useRequireAuth("connect");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready || !me) {
    return <AuthLoading />;
  }

  async function onAddGoogle() {
    setError(null);
    setBusy(true);
    try {
      await startGoogleLink();
      router.replace("/username");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link Google.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.content}>
        <Text style={[styles.lead, webText]}>
          Optionally link another sign-in method to this account. You can skip and add it later from Home.
        </Text>

        {!me.linked.google ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add Google"
            style={[styles.button, (!me.configured.google || busy) && styles.buttonDisabled]}
            disabled={!me.configured.google || busy}
            onPress={onAddGoogle}
          >
            <Text style={[styles.buttonText, webText]}>
              {busy ? "Opening Google…" : me.configured.google ? "Add Google" : "Google is not configured"}
            </Text>
          </Pressable>
        ) : (
          <Text style={styles.status}>
            {me.googleEmail ? `Google ${me.googleEmail} is connected.` : "Google is connected."}
          </Text>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add Apple"
          style={[styles.button, styles.secondary, styles.buttonDisabled]}
          disabled
        >
          <Text style={[styles.buttonText, styles.secondaryText, webText]}>
            Add Apple (not configured)
          </Text>
        </Pressable>

        {!me.linked.phone ? (
          <>
            <Text style={styles.label}>Add a phone number</Text>
            <PhoneLinkForm onLinked={() => router.replace("/username")} />
          </>
        ) : (
          <Text style={styles.status}>Phone {me.phoneE164} is connected.</Text>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {me.linked.google || me.linked.apple ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Submit"
            style={styles.button}
            disabled={busy}
            onPress={() => router.replace("/username")}
          >
            <Text style={[styles.buttonText, webText]}>Submit</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip"
            style={[styles.button, styles.ghost]}
            disabled={busy}
            onPress={() => router.replace("/username")}
          >
            <Text style={[styles.buttonText, styles.ghostText, webText]}>Skip for now</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scroll: {
    flexGrow: 1,
    padding: 24,
  },
  content: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    gap: 12,
  },
  lead: {
    color: colors.muted,
    lineHeight: 22,
  },
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 8,
  },
  status: {
    color: colors.text,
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
    marginTop: 8,
  },
  ghostText: {
    color: colors.text,
  },
  error: {
    color: colors.danger,
  },
});
