import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
  ApiError,
  getGroup,
  inviteToGroup,
  leaveGroup,
  promoteGroupMember,
  removeGroupMember,
} from "../lib/api";
import type { GroupDetail, GroupMember } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { connectChat } from "../lib/socket";
import { useTheme, useThemedStyles, webText, type Palette } from "../lib/theme";

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

export default function GroupMembersScreen() {
  const router = useRouter();
  const colors = useTheme();
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ id?: string | string[]; name?: string | string[] }>();
  const groupId = firstParam(params.id).trim();
  const paramName = firstParam(params.name).trim();
  const { me, ready } = useRequireAuth("group-members");
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteUsername, setInviteUsername] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteNote, setInviteNote] = useState<string | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState<GroupMember | null>(null);
  const [confirmingPromote, setConfirmingPromote] = useState<GroupMember | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const load = useCallback(async () => {
    if (!groupId) {
      return;
    }
    try {
      const data = await getGroup(groupId);
      setDetail(data);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        router.replace("/groups");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load members.");
    }
  }, [groupId, router]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    navigation.setOptions({ title: paramName ? `${paramName} members` : "Members" });
  }, [navigation, paramName]);

  useEffect(() => {
    if (!ready || !me || !groupId) {
      return;
    }
    const socket = connectChat({
      onMessage() {
        /* Members screen only watches group events. */
      },
      onEvent(event) {
        if (event.type === "group_update" && event.groupId === groupId) {
          void load();
        }
      },
    });
    return () => {
      socket.close();
    };
  }, [ready, me, groupId, load]);

  async function onInvite() {
    const value = inviteUsername.trim();
    if (!value || inviting || !groupId) {
      return;
    }
    setInviting(true);
    setError(null);
    setInviteNote(null);
    try {
      const result = await inviteToGroup(groupId, value);
      setInviteUsername("");
      setInviteNote(`Invite sent to @${result.username}. They join after they accept.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that invite.");
    } finally {
      setInviting(false);
    }
  }

  async function onConfirmPromote() {
    if (!confirmingPromote || !groupId) {
      return;
    }
    setBusyName(confirmingPromote.username);
    setError(null);
    try {
      await promoteGroupMember(groupId, confirmingPromote.username);
      setConfirmingPromote(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make that person an owner.");
      setConfirmingPromote(null);
    } finally {
      setBusyName(null);
    }
  }

  async function onConfirmRemove() {
    if (!confirmingRemove || !groupId) {
      return;
    }
    setBusyName(confirmingRemove.username);
    setError(null);
    try {
      await removeGroupMember(groupId, confirmingRemove.username);
      setConfirmingRemove(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that member.");
      setConfirmingRemove(null);
    } finally {
      setBusyName(null);
    }
  }

  async function onLeave(newOwnerUsername?: string) {
    if (leaving || !groupId) {
      return;
    }
    setLeaving(true);
    setError(null);
    try {
      await leaveGroup(groupId, newOwnerUsername);
      setLeaveOpen(false);
      router.replace("/groups");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave this group.");
      setLeaveOpen(false);
    } finally {
      setLeaving(false);
    }
  }

  if (!ready || !me || !groupId) {
    return <AuthLoading />;
  }

  const isOwner = detail?.myRole === "owner";
  const ownerCount = detail?.members.filter((member) => member.role === "owner").length ?? 0;
  const soleOwnerNeedsSuccessor = Boolean(
    isOwner && ownerCount === 1 && (detail?.members.length ?? 0) > 1
  );
  const others = (detail?.members ?? []).filter((member) => member.userId !== me.internalId);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={[styles.lead, webText]}>
        Owners can invite people and remove members. Owners cannot be removed — they have to leave.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {inviteNote ? <Text style={styles.note}>{inviteNote}</Text> : null}

      {isOwner ? (
        <View style={styles.inviteBox}>
          <Text style={styles.label}>Invite by username</Text>
          <TextInput
            style={styles.input}
            placeholder="@username"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            value={inviteUsername}
            onChangeText={(value) => {
              setInviteUsername(value);
              setInviteNote(null);
            }}
            onSubmitEditing={() => {
              void onInvite();
            }}
            returnKeyType="send"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send group invite"
            style={[styles.button, (inviting || !inviteUsername.trim()) && styles.buttonDisabled]}
            disabled={inviting || !inviteUsername.trim()}
            onPress={() => {
              void onInvite();
            }}
          >
            <Text style={styles.buttonText}>{inviting ? "Sending…" : "Send invite"}</Text>
          </Pressable>
        </View>
      ) : null}

      {(detail?.members ?? []).map((member) => {
        const mine = member.userId === me.internalId;
        return (
          <View key={member.userId} style={styles.card}>
            <Text style={styles.name}>
              @{member.username}
              {mine ? " (you)" : ""}
            </Text>
            <Text style={styles.meta}>{member.role}</Text>
            {isOwner && !mine && member.role === "member" ? (
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Make ${member.username} an owner`}
                  style={[styles.rowButton, styles.secondary, busyName === member.username && styles.buttonDisabled]}
                  disabled={busyName === member.username}
                  onPress={() => setConfirmingPromote(member)}
                >
                  <Text style={styles.secondaryText}>Make owner</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${member.username}`}
                  style={[styles.rowButton, styles.dangerOutline, busyName === member.username && styles.buttonDisabled]}
                  disabled={busyName === member.username}
                  onPress={() => setConfirmingRemove(member)}
                >
                  <Text style={styles.dangerOutlineText}>Remove</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Leave group"
        style={[styles.button, styles.leaveButton]}
        onPress={() => setLeaveOpen(true)}
      >
        <Text style={styles.leaveText}>Leave group</Text>
      </Pressable>

      <Modal
        visible={confirmingPromote !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmingPromote(null)}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setConfirmingPromote(null)} />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>
              Make @{confirmingPromote?.username} an owner?
            </Text>
            <Text style={[styles.dialogBody, webText]}>
              They will be able to invite people, remove members, and make other people owners.
            </Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel promote"
                style={[styles.dialogButton, styles.rowButton]}
                onPress={() => setConfirmingPromote(null)}
              >
                <Text style={styles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirm make ${confirmingPromote?.username ?? ""} an owner`}
                style={[styles.dialogButton, styles.rowButton, styles.accentButton]}
                onPress={() => {
                  void onConfirmPromote();
                }}
              >
                <Text style={styles.buttonText}>Make owner</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={confirmingRemove !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmingRemove(null)}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setConfirmingRemove(null)} />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>Remove @{confirmingRemove?.username}?</Text>
            <Text style={[styles.dialogBody, webText]}>
              They will stop receiving messages from this group. You can invite them again later.
            </Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel remove"
                style={[styles.dialogButton, styles.rowButton]}
                onPress={() => setConfirmingRemove(null)}
              >
                <Text style={styles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirm remove ${confirmingRemove?.username ?? ""}`}
                style={[styles.dialogButton, styles.rowButton, styles.dangerButton]}
                onPress={() => {
                  void onConfirmRemove();
                }}
              >
                <Text style={styles.dangerText}>Remove</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={leaveOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!leaving) {
            setLeaveOpen(false);
          }
        }}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!leaving) {
                setLeaveOpen(false);
              }
            }}
          />
          <View accessibilityViewIsModal style={styles.dialog}>
            {soleOwnerNeedsSuccessor ? (
              <>
                <Text style={[styles.dialogTitle, webText]}>Choose a new owner</Text>
                <Text style={[styles.dialogBody, webText]}>
                  You are the only owner. Pick someone to become owner before you leave.
                </Text>
                {others.map((member) => (
                  <Pressable
                    key={member.userId}
                    accessibilityRole="button"
                    accessibilityLabel={`Leave and make ${member.username} owner`}
                    style={[styles.dialogButton, leaving && styles.buttonDisabled]}
                    disabled={leaving}
                    onPress={() => {
                      void onLeave(member.username);
                    }}
                  >
                    <Text style={styles.secondaryText}>@{member.username}</Text>
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel leave"
                  style={styles.dialogButton}
                  disabled={leaving}
                  onPress={() => setLeaveOpen(false)}
                >
                  <Text style={styles.secondaryText}>Cancel</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.dialogTitle, webText]}>Leave this group?</Text>
                <Text style={[styles.dialogBody, webText]}>
                  You will stop receiving messages. You can be invited again later.
                </Text>
                <View style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Stay in group"
                    style={[styles.dialogButton, styles.rowButton]}
                    disabled={leaving}
                    onPress={() => setLeaveOpen(false)}
                  >
                    <Text style={styles.secondaryText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Confirm leave group"
                    style={[styles.dialogButton, styles.rowButton, styles.dangerButton]}
                    disabled={leaving}
                    onPress={() => {
                      void onLeave();
                    }}
                  >
                    <Text style={styles.dangerText}>{leaving ? "Leaving…" : "Leave"}</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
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
  error: {
    color: colors.danger,
  },
  note: {
    color: colors.text,
    lineHeight: 22,
  },
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  inviteBox: {
    gap: 10,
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
  secondary: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
  },
  secondaryText: {
    color: colors.text,
    fontWeight: "700",
  },
  dangerOutline: {
    backgroundColor: colors.bg,
    borderColor: colors.danger,
    borderWidth: 1,
  },
  dangerOutlineText: {
    color: colors.danger,
    fontWeight: "700",
  },
  leaveButton: {
    backgroundColor: colors.bg,
    borderColor: colors.danger,
    borderWidth: 1,
    marginTop: 8,
  },
  leaveText: {
    color: colors.danger,
    fontWeight: "700",
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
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
  dialogButton: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  accentButton: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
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
