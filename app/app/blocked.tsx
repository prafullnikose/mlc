import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { getBlocked, unblockUser } from "../lib/api";
import type { BlockedUser } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";

export default function BlockedScreen() {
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <Text style={[styles.lead, webText]}>
        Blocked accounts cannot send you requests or messages. Unblocking does not reopen a chat —
        they need to send a request again.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {users.length === 0 ? (
        <Text style={[styles.empty, webText]}>No blocked accounts.</Text>
      ) : (
        users.map((item) => (
          <View key={item.username} style={styles.card}>
            <Text style={styles.name}>@{item.username}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${item.username}`}
              style={[styles.button, busyName === item.username && styles.buttonDisabled]}
              disabled={busyName === item.username}
              onPress={() => {
                void onUnblock(item.username);
              }}
            >
              <Text style={styles.buttonText}>
                {busyName === item.username ? "Unblocking…" : "Unblock"}
              </Text>
            </Pressable>
          </View>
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
    gap: 12,
  },
  name: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: colors.accentText,
    fontWeight: "700",
  },
});
