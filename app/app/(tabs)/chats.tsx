import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { getChats } from "../../lib/api";
import { chatKey, usePreviews } from "../../lib/chatStore";
import { formatListTime } from "../../lib/format";
import type { ChatListItem } from "../../lib/types";
import { useSignOut } from "../../lib/useSignOut";
import { AuthLoading, useRequireAuth } from "../../lib/useRequireAuth";
import { useTheme, webText } from "../../lib/theme";
import { OverflowMenu } from "../../components/ui/Dialogs";
import { EmptyState, Fab, ListRow, SearchBar } from "../../components/ui/ListParts";

export default function ChatsScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const colors = useTheme();
  const { me, ready } = useRequireAuth("chats");
  const previews = usePreviews();
  const signOut = useSignOut();
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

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

  const requestSignOut = signOut.request;
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <OverflowMenu
          items={[
            { label: "Blocked accounts", onPress: () => router.push("/blocked") },
            { label: "Language", onPress: () => router.push("/language") },
            { label: "Sign out", onPress: requestSignOut, danger: true },
          ]}
        />
      ),
    });
  }, [navigation, router, requestSignOut]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/^@/, "");
    return chats
      .filter((item) => !needle || item.peerUsername.toLowerCase().includes(needle))
      .sort((a, b) => {
        const aTs = previews[chatKey.peer(a.peerId)]?.ts ?? 0;
        const bTs = previews[chatKey.peer(b.peerId)]?.ts ?? 0;
        if (aTs !== bTs) {
          return bTs - aTs;
        }
        return a.peerUsername.localeCompare(b.peerUsername);
      });
  }, [chats, previews, query]);

  if (!ready || !me) {
    return <AuthLoading />;
  }

  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search chats" />
      {error ? <Text style={[styles.error, { color: colors.danger }, webText]}>{error}</Text> : null}
      <FlatList
        data={rows}
        keyExtractor={(item) => item.chatId}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState
            title={query ? "No chats match your search" : "No chats yet"}
            body={query ? undefined : "Tap the + button to find someone by username and send a request."}
          />
        }
        renderItem={({ item }) => {
          const preview = previews[chatKey.peer(item.peerId)];
          const subtitle = preview
            ? `${preview.mine ? "You: " : ""}${preview.text}`
            : item.blocked
              ? "Can't message right now"
              : "Tap to start chatting";
          return (
            <ListRow
              title={`@${item.peerUsername}`}
              avatarName={item.peerUsername}
              subtitle={subtitle}
              time={preview ? formatListTime(preview.ts) : undefined}
              unread={preview?.unread}
              accessibilityLabel={`Open chat with ${item.peerUsername}`}
              onPress={() =>
                router.push({
                  pathname: "/chat",
                  params: { to: item.peerId, name: item.peerUsername },
                })
              }
            />
          );
        }}
      />
      <Fab label="New chat" onPress={() => router.push("/find")} />
      {signOut.dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  list: {
    paddingBottom: 100,
  },
  error: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
});
