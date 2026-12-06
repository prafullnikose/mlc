import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { PhoneLinkForm } from "../components/PhoneLinkForm";
import { getIncomingGroupInvites, getIncomingRequests } from "../lib/api";
import { signOutGoogle, startGoogleLink } from "../lib/auth/google";
import { signOut } from "../lib/session";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";
import { languageName } from "../lib/translate/languages";
import { getPreferredLang } from "../lib/translate/prefs";

export default function HomeScreen() {
  const router = useRouter();
  const { me, ready, refresh } = useRequireAuth("home");
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState("en");
  const [requestCount, setRequestCount] = useState(0);
  const [groupInviteCount, setGroupInviteCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      void getPreferredLang().then(setLang);
      void getIncomingRequests()
        .then((data) => setRequestCount(data.requests.length))
        .catch(() => setRequestCount(0));
      void getIncomingGroupInvites()
        .then((data) => setGroupInviteCount(data.invites.length))
        .catch(() => setGroupInviteCount(0));
    }, [])
  );

  async function onSignOut() {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await signOut();
      await signOutGoogle();
      setConfirmingSignOut(false);
      router.replace("/sign-in");
    } finally {
      setSigningOut(false);
    }
  }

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

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.kicker}>Signed in</Text>
      <Text style={styles.title}>{me.username ? `@${me.username}` : "…"}</Text>
      <Text style={styles.meta}>Internal ID</Text>
      <Text style={styles.id}>{me.internalId}</Text>
      <Text style={[styles.note, webText]}>
        This UUID is permanent. The username can change later without breaking anything downstream.
      </Text>
      <Text style={[styles.note, webText]}>
        Find someone by exact username, send a request, and chat after they accept.
        Messages are live only — they are not stored.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Find someone"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/find")}
      >
        <Text style={styles.addButtonText}>Find someone</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Requests"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/requests")}
      >
        <Text style={styles.addButtonText}>
          {requestCount > 0 ? `Requests (${requestCount})` : "Requests"}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chats"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/chats")}
      >
        <Text style={styles.addButtonText}>Chats</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Groups"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/groups")}
      >
        <Text style={styles.addButtonText}>
          {groupInviteCount > 0 ? `Groups (${groupInviteCount})` : "Groups"}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Blocked"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/blocked")}
      >
        <Text style={styles.addButtonText}>Blocked</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Language"
        style={[styles.button, styles.addButton]}
        onPress={() => router.push("/settings")}
      >
        <Text style={styles.addButtonText}>Language · {languageName(lang)}</Text>
      </Pressable>

      <Text style={styles.section}>Sign-in methods</Text>
      <Text style={styles.status}>
        {me.linked.phone ? `Phone ${me.phoneE164}` : "Phone not linked"}
      </Text>
      <Text style={styles.status}>
        {me.linked.google
          ? me.googleEmail
            ? `Google ${me.googleEmail}`
            : "Google connected"
          : "Google not linked"}
      </Text>
      <Text style={styles.status}>{me.linked.apple ? "Apple connected" : "Apple not linked"}</Text>

      {!me.linked.google ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add Google"
          style={[styles.button, styles.addButton, (!me.configured.google || busy) && styles.buttonDisabled]}
          disabled={!me.configured.google || busy}
          onPress={onAddGoogle}
        >
          <Text style={styles.addButtonText}>
            {busy ? "Opening Google…" : me.configured.google ? "Add Google" : "Google is not configured"}
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add Apple"
        style={[styles.button, styles.addButton, styles.buttonDisabled]}
        disabled
      >
        <Text style={styles.addButtonText}>Add Apple (not configured)</Text>
      </Pressable>

      {!me.linked.phone ? (
        <View style={styles.phoneBlock}>
          <Text style={styles.meta}>Add a phone number</Text>
          <PhoneLinkForm onLinked={() => refresh()} />
        </View>
      ) : null}

      {error ? <Text style={styles.linkError}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        style={styles.button}
        onPress={() => setConfirmingSignOut(true)}
      >
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>

      <Modal
        visible={confirmingSignOut}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!signingOut) {
            setConfirmingSignOut(false);
          }
        }}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!signingOut) {
                setConfirmingSignOut(false);
              }
            }}
          />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>Sign out?</Text>
            <Text style={[styles.dialogBody, webText]}>
              You will need to sign in again to use this account.
            </Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel sign out"
                style={[styles.dialogButton, styles.rowButton]}
                disabled={signingOut}
                onPress={() => setConfirmingSignOut(false)}
              >
                <Text style={styles.buttonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm sign out"
                style={[styles.dialogButton, styles.rowButton, styles.dangerButton]}
                disabled={signingOut}
                onPress={onSignOut}
              >
                <Text style={[styles.buttonText, styles.dangerText]}>
                  {signingOut ? "Signing out…" : "Sign out"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    flexGrow: 1,
    padding: 24,
    gap: 10,
    justifyContent: "center",
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
  },
  kicker: {
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "700",
  },
  meta: {
    color: colors.muted,
    marginTop: 12,
  },
  id: {
    color: colors.text,
    fontFamily: "monospace",
  },
  note: {
    color: colors.muted,
    lineHeight: 22,
  },
  section: {
    color: colors.text,
    fontWeight: "700",
    marginTop: 16,
  },
  status: {
    color: colors.text,
  },
  phoneBlock: {
    marginTop: 8,
    gap: 8,
  },
  addButton: {
    marginTop: 8,
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  addButtonText: {
    color: colors.accentText,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  linkError: {
    color: colors.danger,
  },
  button: {
    marginTop: 16,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: {
    color: colors.text,
    fontWeight: "700",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dialog: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    zIndex: 1,
  },
  dialogTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
  dialogBody: {
    color: colors.muted,
    lineHeight: 22,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  rowButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  dialogButton: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  dangerButton: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  dangerText: {
    color: colors.accentText,
  },
});
