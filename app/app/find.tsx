import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { searchUser, sendRequest } from "../lib/api";
import type { SearchResult } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";

export default function FindScreen() {
  const router = useRouter();
  const { me, ready } = useRequireAuth("find");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<SearchResult | null>(null);

  async function onSearch() {
    const value = username.trim();
    if (!value) {
      setError("Enter the other person's username.");
      return;
    }
    setError(null);
    setFound(null);
    setBusy(true);
    try {
      setFound(await searchUser(value));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not find that username.");
    } finally {
      setBusy(false);
    }
  }

  async function onSendRequest() {
    if (!found) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      setFound(await sendRequest(found.username));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that request.");
    } finally {
      setBusy(false);
    }
  }

  function onOpenChat() {
    if (!found?.peerId) {
      router.push("/chats");
      return;
    }
    router.push({
      pathname: "/chat",
      params: { to: found.peerId, name: found.username },
    });
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  const canSend = found && (found.relation === "none" || found.relation === "incoming_pending");
  const alreadySent = found?.relation === "outgoing_pending";
  const connected = found?.relation === "connected";

  return (
    <View style={styles.page}>
      <View style={styles.content}>
        <Text style={[styles.lead, webText]}>
          Enter an exact username. If they exist, you can send a request. A chat opens only after they accept.
        </Text>
        <Text style={styles.label}>Username</Text>
        <TextInput
          style={styles.input}
          placeholder="@username"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          value={username}
          onChangeText={(value) => {
            setUsername(value);
            setFound(null);
            setError(null);
          }}
          onSubmitEditing={() => {
            void onSearch();
          }}
          returnKeyType="search"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search"
          style={[styles.button, (busy || !username.trim()) && styles.buttonDisabled]}
          disabled={busy || !username.trim()}
          onPress={() => {
            void onSearch();
          }}
        >
          <Text style={styles.buttonText}>{busy && !found ? "Searching…" : "Search"}</Text>
        </Pressable>

        {found ? (
          <View style={styles.result}>
            <Text style={styles.resultName}>@{found.username}</Text>
            {canSend ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send request"
                style={[styles.button, busy && styles.buttonDisabled]}
                disabled={busy}
                onPress={() => {
                  void onSendRequest();
                }}
              >
                <Text style={styles.buttonText}>{busy ? "Sending…" : "Send request"}</Text>
              </Pressable>
            ) : null}
            {alreadySent ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Request sent"
                style={[styles.button, styles.buttonDisabled]}
                disabled
              >
                <Text style={styles.buttonText}>Request sent</Text>
              </Pressable>
            ) : null}
            {connected ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open chat"
                style={styles.button}
                onPress={onOpenChat}
              >
                <Text style={styles.buttonText}>Open chat</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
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
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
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
  error: {
    color: colors.danger,
  },
  result: {
    marginTop: 8,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  resultName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
});
