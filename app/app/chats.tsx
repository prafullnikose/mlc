import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { getChats } from "../lib/api";
import type { ChatListItem } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";

export default function ChatsScreen() {
  const router = useRouter();
  const { me, ready } = useRequireAuth("chats");
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getChats();
      setChats(data.chats);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chats.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  if (!ready || !me) {
    return <AuthLoading />;
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <Text style={[styles.lead, webText]}>
        Chats appear here after a request is accepted. Messages are live only — both of you must be online.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {chats.length === 0 ? (
        <Text style={[styles.empty, webText]}>No chats yet. Find someone and send a request.</Text>
      ) : (
        chats.map((item) => (
          <Pressable
            key={item.chatId}
            accessibilityRole="button"
            accessibilityLabel={`Open chat with ${item.peerUsername}`}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/chat",
                params: { to: item.peerId, name: item.peerUsername },
              })
            }
          >
            <Text style={styles.name}>@{item.peerUsername}</Text>
            <Text style={styles.meta}>{item.blocked ? "Can't message right now" : "Open chat"}</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 24,
    gap: 12,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
  },
  lead: {
    color: colors.muted,
    lineHeight: 22,
  },
  empty: {
    color: colors.muted,
    lineHeight: 22,
    marginTop: 8,
  },
  error: {
    color: colors.danger,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 4,
  },
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
  },
  meta: {
    color: colors.muted,
    fontSize: 13,
  },
});
