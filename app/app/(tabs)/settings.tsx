import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { PhoneLinkForm } from "../../components/PhoneLinkForm";
import { Avatar } from "../../components/ui/Avatar";
import { PrimaryButton } from "../../components/ui/Buttons";
import { SectionLabel } from "../../components/ui/ListParts";
import { ErrorText } from "../../components/ui/TextField";
import { startGoogleLink } from "../../lib/auth/google";
import { useTheme } from "../../lib/theme";
import { languageName } from "../../lib/translate/languages";
import { getPreferredLang } from "../../lib/translate/prefs";
import { AuthLoading, useRequireAuth } from "../../lib/useRequireAuth";
import { useSignOut } from "../../lib/useSignOut";

function SettingsRow({
  title,
  detail,
  danger,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  detail?: string;
  danger?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.card },
      ]}
    >
      <Text style={[styles.rowTitle, { color: danger ? colors.danger : colors.text }]}>{title}</Text>
      {detail ? (
        <Text style={[styles.rowDetail, { color: colors.muted }]} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function SettingsTab() {
  const router = useRouter();
  const colors = useTheme();
  const { me, ready, refresh } = useRequireAuth("settings");
  const signOut = useSignOut();
  const [lang, setLang] = useState("en");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getPreferredLang().then(setLang);
    }, [])
  );

  async function onAddGoogle() {
    setError(null);
    setBusy(true);
    try {
      await startGoogleLink();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link Google.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  const displayName = me.username ?? "…";

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.page}>
      <View style={styles.profile}>
        <Avatar name={displayName} size={84} />
        <Text style={[styles.profileName, { color: colors.text }]}>
          {me.username ? `@${me.username}` : "…"}
        </Text>
        <Text style={[styles.profileId, { color: colors.muted }]} selectable>
          ID {me.internalId}
        </Text>
      </View>

      <SectionLabel>Preferences</SectionLabel>
      <SettingsRow
        title="Language"
        detail={languageName(lang)}
        onPress={() => router.push("/language")}
      />
      <SettingsRow title="Blocked accounts" onPress={() => router.push("/blocked")} />

      <SectionLabel>Sign-in methods</SectionLabel>
      <SettingsRow
        title="Phone"
        detail={me.linked.phone ? (me.phoneE164 ?? "Connected") : "Not linked"}
      />
      <SettingsRow
        title="Google"
        detail={
          me.linked.google ? (me.googleEmail ?? "Connected") : me.configured.google ? "Not linked" : "Not configured"
        }
      />
      <SettingsRow title="Apple" detail={me.linked.apple ? "Connected" : "Not configured"} />

      <View style={styles.actions}>
        {!me.linked.google && me.configured.google ? (
          <PrimaryButton
            label={busy ? "Opening Google…" : "Add Google"}
            accessibilityLabel="Add Google"
            disabled={busy}
            onPress={() => {
              void onAddGoogle();
            }}
          />
        ) : null}
        {!me.linked.phone ? (
          <>
            <Text style={[styles.hint, { color: colors.muted }]}>Add a phone number</Text>
            <PhoneLinkForm onLinked={() => void refresh()} />
          </>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </View>

      <SectionLabel>Account</SectionLabel>
      <SettingsRow title="Sign out" danger onPress={signOut.request} />

      <Text style={[styles.footer, { color: colors.muted }]}>
        Messages are live only and are not stored on the server. Chat previews are kept on this device.
      </Text>
      {signOut.dialog}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingBottom: 32,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  profile: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 24,
  },
  profileName: {
    fontSize: 22,
    fontWeight: "700",
  },
  profileId: {
    fontSize: 12,
    fontFamily: "monospace",
    paddingHorizontal: 24,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: {
    fontSize: 16,
  },
  rowDetail: {
    flexShrink: 1,
    fontSize: 14,
  },
  actions: {
    gap: 12,
    padding: 16,
  },
  hint: {
    fontSize: 13,
    fontWeight: "600",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 24,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
});
