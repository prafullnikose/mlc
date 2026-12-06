import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  acceptGroupInvite,
  createGroup,
  declineGroupInvite,
  getGroups,
  getIncomingGroupInvites,
} from "../lib/api";
import type { GroupListItem, IncomingGroupInvite } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { connectChat } from "../lib/socket";
import { colors, webText } from "../lib/theme";

export default function GroupsScreen() {
  const router = useRouter();
  const { me, ready } = useRequireAuth("groups");
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [invites, setInvites] = useState<IncomingGroupInvite[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [groupData, inviteData] = await Promise.all([getGroups(), getIncomingGroupInvites()]);
      setGroups(groupData.groups);
      setInvites(inviteData.invites);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load groups.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (!ready || !me) {
      return;
    }
    const socket = connectChat({
      onMessage() {
        /* List screen only watches group events. */
      },
      onEvent() {
        void load();
      },
    });
    return () => {
      socket.close();
    };
  }, [ready, me, load]);

  async function onCreate() {
    const value = name.trim();
    if (!value || creating) {
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const group = await createGroup(value);
      setName("");
      router.push({
        pathname: "/group",
        params: { id: group.groupId, name: group.name },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create that group.");
    } finally {
      setCreating(false);
    }
  }

  async function onAccept(item: IncomingGroupInvite) {
    setBusyId(item.id);
    setError(null);
    try {
      const result = await acceptGroupInvite(item.id);
      setInvites((prev) => prev.filter((row) => row.id !== item.id));
      router.push({
        pathname: "/group",
        params: { id: result.groupId, name: result.groupName },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept that invite.");
    } finally {
      setBusyId(null);
    }
  }

  async function onDecline(item: IncomingGroupInvite) {
    setBusyId(item.id);
    setError(null);
    try {
      await declineGroupInvite(item.id);
      setInvites((prev) => prev.filter((row) => row.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not decline that invite.");
    } finally {
      setBusyId(null);
    }
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={[styles.lead, webText]}>
        Create a group, then invite people by username. They join only after they accept. Messages are
        live only — everyone must be online.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.label}>New group</Text>
      <TextInput
        style={styles.input}
        placeholder="Group name"
        placeholderTextColor={colors.muted}
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => {
          void onCreate();
        }}
        returnKeyType="done"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Create group"
        style={[styles.button, (creating || !name.trim()) && styles.buttonDisabled]}
        disabled={creating || !name.trim()}
        onPress={() => {
          void onCreate();
        }}
      >
        <Text style={styles.buttonText}>{creating ? "Creating…" : "Create group"}</Text>
      </Pressable>

      <Text style={styles.section}>Invites</Text>
      {invites.length === 0 ? (
        <Text style={[styles.empty, webText]}>No pending group invites.</Text>
      ) : (
        invites.map((item) => (
          <View key={item.id} style={styles.card}>
            <Text style={styles.name}>{item.groupName}</Text>
            <Text style={styles.meta}>Invited by @{item.fromUsername}</Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Accept invite to ${item.groupName}`}
                style={[styles.rowButton, styles.accept, busyId === item.id && styles.buttonDisabled]}
                disabled={busyId === item.id}
                onPress={() => {
                  void onAccept(item);
                }}
              >
                <Text style={styles.acceptText}>{busyId === item.id ? "…" : "Accept"}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decline invite to ${item.groupName}`}
                style={[styles.rowButton, styles.decline, busyId === item.id && styles.buttonDisabled]}
                disabled={busyId === item.id}
                onPress={() => {
                  void onDecline(item);
                }}
              >
                <Text style={styles.declineText}>Decline</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}

      <Text style={styles.section}>Your groups</Text>
      {groups.length === 0 ? (
        <Text style={[styles.empty, webText]}>No groups yet.</Text>
      ) : (
        groups.map((item) => (
          <Pressable
            key={item.groupId}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.name}`}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/group",
                params: { id: item.groupId, name: item.name },
              })
            }
          >
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.meta}>
              {item.memberCount} {item.memberCount === 1 ? "member" : "members"} · {item.role}
            </Text>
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
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 8,
  },
  section: {
    color: colors.text,
    fontWeight: "700",
    marginTop: 12,
  },
  empty: {
    color: colors.muted,
    lineHeight: 22,
  },
  error: {
    color: colors.danger,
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
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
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
  row: {
    flexDirection: "row",
    gap: 10,
  },
  rowButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  accept: {
    backgroundColor: colors.accent,
  },
  acceptText: {
    color: colors.accentText,
    fontWeight: "700",
  },
  decline: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
  },
  declineText: {
    color: colors.text,
    fontWeight: "700",
  },
});
