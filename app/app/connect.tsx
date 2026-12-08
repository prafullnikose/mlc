import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { PhoneLinkForm } from "../components/PhoneLinkForm";
import { PrimaryButton, SecondaryButton } from "../components/ui/Buttons";
import { Screen } from "../components/ui/Screen";
import { ErrorText } from "../components/ui/TextField";
import { startGoogleLink } from "../lib/auth/google";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { useTheme, webText } from "../lib/theme";

function MethodRow({ glyph, title, status }: { glyph: string; title: string; status: string }) {
  const colors = useTheme();
  return (
    <View style={styles.methodRow}>
      <View style={[styles.methodIcon, { backgroundColor: colors.card }]}>
        <Text style={[styles.methodGlyph, { color: colors.accent }]}>{glyph}</Text>
      </View>
      <View style={styles.methodText}>
        <Text style={[styles.methodTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.methodStatus, { color: colors.muted }]} numberOfLines={1}>
          {status}
        </Text>
      </View>
    </View>
  );
}

export default function ConnectScreen() {
  const router = useRouter();
  const colors = useTheme();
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
    <Screen scroll contentStyle={styles.content}>
      <Text style={[styles.title, { color: colors.text }, webText]}>Connect your accounts</Text>
      <Text style={[styles.lead, { color: colors.muted }, webText]}>
        Optionally link another sign-in method to this account. You can skip and add it later from
        Settings.
      </Text>

      <MethodRow
        glyph="G"
        title="Google"
        status={
          me.linked.google
            ? (me.googleEmail ?? "Connected")
            : me.configured.google
              ? "Not linked"
              : "Not configured"
        }
      />
      {!me.linked.google ? (
        <PrimaryButton
          label={busy ? "Opening Google…" : me.configured.google ? "Add Google" : "Google is not configured"}
          accessibilityLabel="Add Google"
          disabled={!me.configured.google || busy}
          onPress={() => {
            void onAddGoogle();
          }}
        />
      ) : null}

      <MethodRow glyph="A" title="Apple" status="Not configured" />

      <MethodRow
        glyph="☎"
        title="Phone"
        status={me.linked.phone ? (me.phoneE164 ?? "Connected") : "Not linked"}
      />
      {!me.linked.phone ? <PhoneLinkForm onLinked={() => router.replace("/username")} /> : null}

      <ErrorText>{error}</ErrorText>

      {me.linked.google || me.linked.apple ? (
        <PrimaryButton
          label="Submit"
          disabled={busy}
          onPress={() => router.replace("/username")}
          style={styles.cta}
        />
      ) : (
        <SecondaryButton
          label="Skip for now"
          accessibilityLabel="Skip"
          disabled={busy}
          onPress={() => router.replace("/username")}
          style={styles.cta}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 48,
    gap: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
  },
  lead: {
    lineHeight: 22,
    fontSize: 15,
  },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 4,
  },
  methodIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  methodGlyph: {
    fontSize: 20,
    fontWeight: "700",
  },
  methodText: {
    flex: 1,
    gap: 2,
  },
  methodTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  methodStatus: {
    fontSize: 13,
  },
  cta: {
    marginTop: 8,
  },
});
