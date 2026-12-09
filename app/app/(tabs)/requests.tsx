import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { acceptRequest, blockUser, declineRequest, getIncomingRequests } from "../../lib/api";
import { refreshBadgeCounts } from "../../lib/badges";
import { dmConversationId } from "../../lib/mls";
import { requestSession } from "../../lib/socket";
import type { IncomingContactRequest } from "../../lib/types";
import { AuthLoading, useRequireAuth } from "../../lib/useRequireAuth";
import { useTheme, webText } from "../../lib/theme";
import { Avatar } from "../../components/ui/Avatar";
import { PrimaryButton, SecondaryButton } from "../../components/ui/Buttons";
import { ConfirmDialog } from "../../components/ui/Dialogs";
import { EmptyState } from "../../components/ui/ListParts";

export default function RequestsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { me, ready } = useRequireAuth("requests");
  const [requests, setRequests] = useState<IncomingContactRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingBlock, setPendingBlock] = useState<IncomingContactRequest | null>(null);
  const [blocking, setBlocking] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getIncomingRequests();
      setRequests(data.requests);
      setError(null);
      void refreshBadgeCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load requests.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  async function onAccept(item: IncomingContactRequest) {
    setBusyId(item.id);
    setError(null);
    try {
      const result = await acceptRequest(item.id);
      setRequests((prev) => prev.filter((row) => row.id !== item.id));
      void refreshBadgeCounts();
      // 1-to-1 MLS handshake: the person who sent the request adds this device to the
      // shared encrypted session (same flow groups use for accepted invites).
      void requestSession(dmConversationId(result.chatId), result.peerId);
      router.push({
        pathname: "/chat",
        params: { to: result.peerId, name: result.peerUsername, chatId: result.chatId },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept that request.");
    } finally {
      setBusyId(null);
    }
  }

  async function onDecline(item: IncomingContactRequest) {
    setBusyId(item.id);
    setError(null);
    try {
      await declineRequest(item.id);
      setRequests((prev) => prev.filter((row) => row.id !== item.id));
      void refreshBadgeCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not decline that request.");
    } finally {
      setBusyId(null);
    }
  }

  async function onConfirmBlock() {
    if (!pendingBlock || blocking) {
      return;
    }
    setBlocking(true);
    setError(null);
    try {
      await blockUser({ requestId: pendingBlock.id });
      const blockedId = pendingBlock.id;
      setPendingBlock(null);
      setRequests((prev) => prev.filter((row) => row.id !== blockedId));
      void refreshBadgeCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not block that account.");
    } finally {
      setBlocking(false);
    }
  }

  if (!ready || !me) {
    return <AuthLoading />;
  }

  const blockName = pendingBlock ? `@${pendingBlock.fromUsername}` : "";

  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      {error ? <Text style={[styles.error, { color: colors.danger }, webText]}>{error}</Text> : null}
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          requests.length > 0 ? (
            <Text style={[styles.lead, { color: colors.muted }, webText]}>
              Accepting opens a chat. Declining does not notify the sender. You can still receive another
              request after a decline unless you block them.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            title="No pending requests"
            body="When someone sends you a request, it shows up here."
          />
        }
        renderItem={({ item }) => {
          const busy = busyId === item.id;
          return (
            <View style={[styles.row, { borderBottomColor: colors.border }]}>
              <Avatar name={item.fromUsername} />
              <View style={styles.body}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  @{item.fromUsername}
                </Text>
                <View style={styles.actions}>
                  <PrimaryButton
                    label={busy ? "…" : "Accept"}
                    accessibilityLabel={`Accept request from ${item.fromUsername}`}
                    disabled={busy}
                    style={styles.smallButton}
                    onPress={() => {
                      void onAccept(item);
                    }}
                  />
                  <SecondaryButton
                    label="Decline"
                    accessibilityLabel={`Decline request from ${item.fromUsername}`}
                    disabled={busy}
                    style={styles.smallButton}
                    onPress={() => {
                      void onDecline(item);
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Block ${item.fromUsername}`}
                    disabled={busy}
                    hitSlop={6}
                    onPress={() => setPendingBlock(item)}
                  >
                    <Text style={[styles.block, { color: colors.danger }, busy && styles.dim]}>Block</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
      />

      <ConfirmDialog
        visible={pendingBlock !== null}
        title={`Block ${blockName}?`}
        body={`Are you sure you want to block ${blockName}? They will not be able to send you requests or messages until you unblock them.`}
        confirmLabel="Block"
        busyLabel="Blocking…"
        busy={blocking}
        danger
        onCancel={() => setPendingBlock(null)}
        onConfirm={() => {
          void onConfirmBlock();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  list: {
    paddingBottom: 24,
  },
  lead: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    lineHeight: 20,
    fontSize: 13,
  },
  error: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  row: {
    flexDirection: "row",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    gap: 8,
  },
  name: {
    fontSize: 17,
    fontWeight: "600",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  smallButton: {
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  block: {
    fontWeight: "700",
    paddingHorizontal: 6,
  },
  dim: {
    opacity: 0.45,
  },
});
