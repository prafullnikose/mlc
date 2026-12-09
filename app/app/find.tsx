import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Avatar } from "../components/ui/Avatar";
import { PrimaryButton } from "../components/ui/Buttons";
import { Screen } from "../components/ui/Screen";
import { ErrorText, TextField } from "../components/ui/TextField";
import { searchUser, sendRequest } from "../lib/api";
import { dmConversationId } from "../lib/mls";
import { requestSession } from "../lib/socket";
import type { SearchResult } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { useTheme, webText } from "../lib/theme";

export default function FindScreen() {
  const router = useRouter();
  const colors = useTheme();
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
      const result = await sendRequest(found.username);
      setFound(result);
      if (result.relation === "connected" && result.peerId && result.chatId) {
        // Their request was waiting, so sending ours opened the chat: start the 1-to-1
        // MLS handshake with them right away.
        void requestSession(dmConversationId(result.chatId), result.peerId);
      }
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
      params: { to: found.peerId, name: found.username, chatId: found.chatId ?? "" },
    });
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  const canSend = found && (found.relation === "none" || found.relation === "incoming_pending");
  const alreadySent = found?.relation === "outgoing_pending";
  const connected = found?.relation === "connected";

  return (
    <Screen scroll>
      <Text style={[styles.lead, { color: colors.muted }, webText]}>
        Enter an exact username. If they exist, you can send a request. A chat opens only after they
        accept.
      </Text>
      <TextField
        label="Username"
        placeholder="@username"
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
      <ErrorText>{error}</ErrorText>
      <PrimaryButton
        label={busy && !found ? "Searching…" : "Search"}
        accessibilityLabel="Search"
        disabled={busy || !username.trim()}
        onPress={() => {
          void onSearch();
        }}
      />

      {found ? (
        <View style={[styles.result, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.resultHeader}>
            <Avatar name={found.username} />
            <Text style={[styles.resultName, { color: colors.text }]} numberOfLines={1}>
              @{found.username}
            </Text>
          </View>
          {canSend ? (
            <PrimaryButton
              label={busy ? "Sending…" : "Send request"}
              accessibilityLabel="Send request"
              disabled={busy}
              onPress={() => {
                void onSendRequest();
              }}
            />
          ) : null}
          {alreadySent ? <PrimaryButton label="Request sent" disabled onPress={() => undefined} /> : null}
          {connected ? <PrimaryButton label="Open chat" onPress={onOpenChat} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: {
    lineHeight: 22,
  },
  result: {
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  resultHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  resultName: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700",
  },
});
