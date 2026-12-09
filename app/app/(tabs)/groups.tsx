import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  acceptGroupInvite,
  createGroup,
  declineGroupInvite,
  getGroups,
  getIncomingGroupInvites,
} from "../../lib/api";
import { refreshBadgeCounts } from "../../lib/badges";
import { createGroupSession, groupConversationId } from "../../lib/mls";
import { chatKey, usePreviews } from "../../lib/chatStore";
import { formatListTime } from "../../lib/format";
import type { GroupListItem, IncomingGroupInvite } from "../../lib/types";
import { AuthLoading, useRequireAuth } from "../../lib/useRequireAuth";
import { connectChat, requestSession } from "../../lib/socket";
import { useTheme, webText } from "../../lib/theme";
import { ConfirmDialog } from "../../components/ui/Dialogs";
import { PrimaryButton, SecondaryButton } from "../../components/ui/Buttons";
import { EmptyState, Fab, ListRow, SearchBar, SectionLabel } from "../../components/ui/ListParts";
import { ErrorText, TextField } from "../../components/ui/TextField";
import { Avatar } from "../../components/ui/Avatar";

export default function GroupsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { me, ready } = useRequireAuth("groups");
  const previews = usePreviews();
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [invites, setInvites] = useState<IncomingGroupInvite[]>([]);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [groupData, inviteData] = await Promise.all([getGroups(), getIncomingGroupInvites()]);
      setGroups(groupData.groups);
      setInvites(inviteData.invites);
      setError(null);
      void refreshBadgeCounts();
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
        /* Message previews are recorded by the tab layout. */
      },
      onEvent() {
        void load();
      },
    });
    return () => {
      socket.close();
    };
  }, [ready, me, load]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return groups
      .filter((item) => !needle || item.name.toLowerCase().includes(needle))
      .sort((a, b) => {
        const aTs = previews[chatKey.group(a.groupId)]?.ts ?? 0;
        const bTs = previews[chatKey.group(b.groupId)]?.ts ?? 0;
        if (aTs !== bTs) {
          return bTs - aTs;
        }
        return a.name.localeCompare(b.name);
      });
  }, [groups, previews, query]);

  async function onCreate() {
    const value = name.trim();
    if (!value || creating) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const group = await createGroup(value);
      // The creator starts the group's MLS session; members are added as they accept.
      await createGroupSession(groupConversationId(group.groupId));
      setName("");
      setCreatingOpen(false);
      router.push({
        pathname: "/group",
        params: { id: group.groupId, name: group.name },
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not create that group.");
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
      void refreshBadgeCounts();
      // Same MLS handshake as 1-to-1: the inviter adds this device to the group's session.
      void requestSession(groupConversationId(result.groupId), result.inviterId);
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
      void refreshBadgeCounts();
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
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search groups" />
        {error ? <Text style={[styles.error, { color: colors.danger }, webText]}>{error}</Text> : null}

        {invites.length > 0 ? (
          <>
            <SectionLabel>Invites</SectionLabel>
            {invites.map((item) => (
              <View key={item.id} style={styles.invite}>
                <Avatar name={item.groupName} />
                <View style={styles.inviteBody}>
                  <Text style={[styles.inviteTitle, { color: colors.text }]} numberOfLines={1}>
                    {item.groupName}
                  </Text>
                  <Text style={[styles.inviteMeta, { color: colors.muted }]} numberOfLines={1}>
                    Invited by @{item.fromUsername}
                  </Text>
                  <View style={styles.inviteActions}>
                    <PrimaryButton
                      label={busyId === item.id ? "…" : "Accept"}
                      accessibilityLabel={`Accept invite to ${item.groupName}`}
                      disabled={busyId === item.id}
                      style={styles.smallButton}
                      onPress={() => {
                        void onAccept(item);
                      }}
                    />
                    <SecondaryButton
                      label="Decline"
                      accessibilityLabel={`Decline invite to ${item.groupName}`}
                      disabled={busyId === item.id}
                      style={styles.smallButton}
                      onPress={() => {
                        void onDecline(item);
                      }}
                    />
                  </View>
                </View>
              </View>
            ))}
            <SectionLabel>Your groups</SectionLabel>
          </>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            title={query ? "No groups match your search" : "No groups yet"}
            body={query ? undefined : "Tap the + button to create a group, then invite people by username."}
          />
        ) : (
          rows.map((item) => {
            const preview = previews[chatKey.group(item.groupId)];
            const subtitle = preview
              ? `${preview.mine ? "You: " : ""}${preview.text}`
              : `${item.memberCount} ${item.memberCount === 1 ? "member" : "members"} · ${item.role}`;
            return (
              <ListRow
                key={item.groupId}
                title={item.name}
                subtitle={subtitle}
                time={preview ? formatListTime(preview.ts) : undefined}
                unread={preview?.unread}
                accessibilityLabel={`Open ${item.name}`}
                onPress={() =>
                  router.push({
                    pathname: "/group",
                    params: { id: item.groupId, name: item.name },
                  })
                }
              />
            );
          })
        )}
      </ScrollView>

      <Fab label="New group" onPress={() => setCreatingOpen(true)} />

      <ConfirmDialog
        visible={creatingOpen}
        title="New group"
        body="Create a group, then invite people by username. They join only after they accept."
        confirmLabel="Create"
        busyLabel="Creating…"
        busy={creating}
        onCancel={() => {
          setCreatingOpen(false);
          setCreateError(null);
        }}
        onConfirm={() => {
          void onCreate();
        }}
      >
        <TextField
          label="Group name"
          placeholder="Group name"
          value={name}
          onChangeText={setName}
          onSubmitEditing={() => {
            void onCreate();
          }}
          returnKeyType="done"
          autoFocus
        />
        <ErrorText>{createError}</ErrorText>
      </ConfirmDialog>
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
  invite: {
    flexDirection: "row",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  inviteBody: {
    flex: 1,
    gap: 4,
  },
  inviteTitle: {
    fontSize: 17,
    fontWeight: "600",
  },
  inviteMeta: {
    fontSize: 14,
  },
  inviteActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  smallButton: {
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
});
