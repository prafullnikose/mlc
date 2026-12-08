import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Avatar } from "../components/ui/Avatar";
import { SecondaryButton } from "../components/ui/Buttons";
import { EmptyState } from "../components/ui/ListParts";
import { getBlocked, unblockUser } from "../lib/api";
import type { BlockedUser } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { useTheme, webText } from "../lib/theme";

export default function BlockedScreen() {
  const colors = useTheme();
  const { me, ready } = useRequireAuth("blocked");
  const [users, setUsers] = useState<BlockedUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getBlocked();
      setUsers(data.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load blocked accounts.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  async function onUnblock(username: string) {
    setBusyName(username);
    setError(null);
    try {
      await unblockUser(username);
      setUsers((prev) => prev.filter((row) => row.username !== username));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unblock that account.");
    } finally {
      setBusyName(null);
    }
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      {error ? <Text style={[styles.error, { color: colors.danger }, webText]}>{error}</Text> : null}
      <FlatList
        data={users}
        keyExtractor={(item) => item.username}
        ListHeaderComponent={
          <Text style={[styles.lead, { color: colors.muted }, webText]}>
            Blocked accounts cannot send you requests or messages. Unblocking does not reopen a chat —
            they need to send a request again.
          </Text>
        }
        ListEmptyComponent={<EmptyState title="No blocked accounts" />}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderBottomColor: colors.border }]}>
            <Avatar name={item.username} size={44} />
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              @{item.username}
            </Text>
            <SecondaryButton
              label={busyName === item.username ? "Unblocking…" : "Unblock"}
              accessibilityLabel={`Unblock ${item.username}`}
              disabled={busyName === item.username}
              style={styles.button}
              onPress={() => {
                void onUnblock(item.username);
              }}
            />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  lead: {
    padding: 16,
    lineHeight: 20,
    fontSize: 13,
  },
  error: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
  },
  button: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
});
