import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { acceptRequest, blockUser, declineRequest, getIncomingRequests } from "../lib/api";
import type { IncomingContactRequest } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";

export default function RequestsScreen() {
  const router = useRouter();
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
      router.push({
        pathname: "/chat",
        params: { to: result.peerId, name: result.peerUsername },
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <Text style={[styles.lead, webText]}>
        Accepting opens a chat. Declining does not notify the sender, and no chat is created. You can
        send another request after a decline unless you are blocked.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {requests.length === 0 ? (
        <Text style={[styles.empty, webText]}>No pending requests.</Text>
      ) : (
        requests.map((item) => (
          <View key={item.id} style={styles.card}>
            <Text style={styles.name}>@{item.fromUsername}</Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Accept request from ${item.fromUsername}`}
                style={[styles.button, styles.accept, busyId === item.id && styles.buttonDisabled]}
                disabled={busyId === item.id}
                onPress={() => {
                  void onAccept(item);
                }}
              >
                <Text style={styles.acceptText}>{busyId === item.id ? "…" : "Accept"}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decline request from ${item.fromUsername}`}
                style={[styles.button, styles.decline, busyId === item.id && styles.buttonDisabled]}
                disabled={busyId === item.id}
                onPress={() => {
                  void onDecline(item);
                }}
              >
                <Text style={styles.declineText}>Decline</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Block ${item.fromUsername}`}
              style={[styles.button, styles.block, busyId === item.id && styles.buttonDisabled]}
              disabled={busyId === item.id}
              onPress={() => setPendingBlock(item)}
            >
              <Text style={styles.blockText}>Block</Text>
            </Pressable>
          </View>
        ))
      )}

      <Modal
        visible={pendingBlock !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!blocking) {
            setPendingBlock(null);
          }
        }}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!blocking) {
                setPendingBlock(null);
              }
            }}
          />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>Block {blockName}?</Text>
            <Text style={[styles.dialogBody, webText]}>
              Are you sure you want to block {blockName}? They will not be able to send you requests
              or messages until you unblock them.
            </Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel block"
                style={[styles.dialogButton, styles.rowButton]}
                disabled={blocking}
                onPress={() => setPendingBlock(null)}
              >
                <Text style={styles.declineText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirm block ${pendingBlock?.fromUsername ?? ""}`}
                style={[styles.dialogButton, styles.rowButton, styles.dangerButton]}
                disabled={blocking}
                onPress={() => {
                  void onConfirmBlock();
                }}
              >
                <Text style={styles.dangerText}>{blocking ? "Blocking…" : "Block"}</Text>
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
  row: {
    flexDirection: "row",
    gap: 10,
  },
  button: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.45,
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
  block: {
    backgroundColor: colors.bg,
    borderColor: colors.danger,
    borderWidth: 1,
    flexGrow: 0,
    flexBasis: "auto",
  },
  blockText: {
    color: colors.danger,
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
    fontWeight: "700",
  },
});
