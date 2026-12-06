import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { blockUser, getChats, unfriend } from "../lib/api";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { connectChat, type IncomingChatMessage, type SocketStatus } from "../lib/socket";
import { colors, webText } from "../lib/theme";
import {
  getTranslateStatus,
  subscribeTranslateStatus,
  translate,
  type TranslateStatus,
} from "../lib/translate/engine";
import { getPreferredLang } from "../lib/translate/prefs";
import { useKeyboardInset } from "../lib/useKeyboardInset";

type ChatLine = {
  id: string;
  from: string;
  text: string;
  displayText: string;
  ts: number;
  mine: boolean;
  lang: string;
  status: "ready" | "translating" | "failed";
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

function modelBannerText(current: TranslateStatus): string | null {
  if (current.phase === "downloading") {
    const total = current.totalBytes > 0 ? ` / ${(current.totalBytes / (1024 * 1024)).toFixed(0)} MB` : "";
    return `Downloading translation model ${(current.bytesWritten / (1024 * 1024)).toFixed(0)} MB${total}`;
  }
  if (current.phase === "verifying") {
    return "Verifying translation model…";
  }
  if (current.phase === "loading") {
    return `Loading translation model ${Math.round(current.progress)}%`;
  }
  if (current.phase === "error") {
    return current.message;
  }
  return null;
}

export default function ChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ to?: string | string[]; name?: string | string[] }>();
  const peerId = firstParam(params.to).trim();
  const peerName = firstParam(params.name).trim();
  const { me, ready } = useRequireAuth("chat");
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [myLang, setMyLang] = useState("en");
  const [modelStatus, setModelStatus] = useState<TranslateStatus>(getTranslateStatus);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [confirmingUnfriend, setConfirmingUnfriend] = useState(false);
  const [unfriending, setUnfriending] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const socketRef = useRef<ReturnType<typeof connectChat> | null>(null);
  const listRef = useRef<FlatList<ChatLine>>(null);
  const peerIdRef = useRef(peerId);
  const myLangRef = useRef(myLang);
  const bottomInset = useKeyboardInset();

  peerIdRef.current = peerId;
  myLangRef.current = myLang;

  useFocusEffect(
    useCallback(() => {
      void getPreferredLang().then(setMyLang);
      if (!peerId) {
        return;
      }
      void getChats()
        .then((data) => {
          const item = data.chats.find((chat) => chat.peerId === peerId);
          if (!item) {
            router.replace("/chats");
            return;
          }
          setBlocked(item.blocked);
        })
        .catch(() => {
          /* Keep the open chat if the list refresh fails. */
        });
    }, [peerId, router])
  );

  useEffect(() => subscribeTranslateStatus(setModelStatus), []);

  useEffect(() => {
    if (!ready || !me) {
      return;
    }
    if (!peerId) {
      router.replace("/chats");
    }
  }, [ready, me, peerId, router]);

  useEffect(() => {
    if (!ready || !me || !peerId) {
      return;
    }

    const socket = connectChat({
      onStatus: setStatus,
      onError(socketError) {
        if (socketError.code === "no_chat") {
          setError("This chat is not open yet. Wait until the other person accepts your request.");
        }
      },
      onMessage(message: IncomingChatMessage) {
        if (message.groupId || message.from !== peerIdRef.current) {
          return;
        }
        const id = `${message.ts}-${message.from}-${Math.random()}`;
        const sameLanguage = !message.lang || message.lang === myLangRef.current;
        const line: ChatLine = {
          id,
          from: message.from,
          text: message.text,
          displayText: sameLanguage ? message.text : "",
          ts: message.ts,
          mine: false,
          lang: message.lang,
          status: sameLanguage ? "ready" : "translating",
        };
        setMessages((prev) => [...prev, line]);
        if (sameLanguage) {
          return;
        }
        void translate(message.text, message.lang, myLangRef.current)
          .then((translated) => {
            setMessages((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, displayText: translated, status: "ready" }
                  : item
              )
            );
          })
          .catch(() => {
            setMessages((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, displayText: message.text, status: "failed" }
                  : item
              )
            );
          });
      },
    });
    socketRef.current = socket;

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [ready, me, peerId]);

  function onSend() {
    const text = draft.trim();
    if (!text || !peerId || blocked) {
      return;
    }
    const sent = socketRef.current?.sendMessage(peerId, text, myLang);
    if (!sent) {
      setError("Not connected. Both accounts need to be online.");
      return;
    }
    const line: ChatLine = {
      id: `${Date.now()}-mine-${Math.random()}`,
      from: me?.internalId ?? "me",
      text,
      displayText: text,
      ts: Date.now(),
      mine: true,
      lang: myLang,
      status: "ready",
    };
    setMessages((prev) => [...prev, line]);
    setDraft("");
    setError(null);
  }

  async function onConfirmBlock() {
    if (blocking) {
      return;
    }
    const username = peerName.trim();
    if (!username) {
      setError("Could not block that account.");
      setConfirmingBlock(false);
      return;
    }
    setBlocking(true);
    setError(null);
    try {
      await blockUser({ username });
      setBlocked(true);
      setConfirmingBlock(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not block that account.");
      setConfirmingBlock(false);
    } finally {
      setBlocking(false);
    }
  }

  async function onConfirmUnfriend() {
    if (unfriending) {
      return;
    }
    const username = peerName.trim();
    if (!username) {
      setError("Could not cancel that friendship.");
      setConfirmingUnfriend(false);
      return;
    }
    setUnfriending(true);
    setError(null);
    try {
      await unfriend(username);
      setConfirmingUnfriend(false);
      router.replace("/chats");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel that friendship.");
      setConfirmingUnfriend(false);
    } finally {
      setUnfriending(false);
    }
  }

  if (!ready || !me || !peerId) {
    return <AuthLoading />;
  }

  const title = peerName ? `@${peerName}` : `${peerId.slice(0, 8)}…`;
  const statusLabel =
    status === "open" ? "Live" : status === "connecting" ? "Connecting…" : "Disconnected";
  const modelBanner = modelBannerText(modelStatus);

  return (
    <View style={[styles.page, { paddingBottom: bottomInset }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Block ${title}`}
              style={styles.blockButton}
              onPress={() => setConfirmingBlock(true)}
            >
              <Text style={styles.blockText}>Block</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cancel friendship with ${title}`}
              style={styles.blockButton}
              onPress={() => setConfirmingUnfriend(true)}
            >
              <Text style={styles.blockText}>Cancel friendship</Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.status}>
          {statusLabel} · you are {me.username ? `@${me.username}` : me.internalId}
        </Text>
        {modelBanner ? <Text style={styles.status}>{modelBanner}</Text> : null}
      </View>

      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={messages}
        keyExtractor={(item) => item.id}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <Text style={[styles.empty, webText]}>
            Messages stay in this session only. Both people must be online.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
            <Text style={[styles.bubbleText, webText]}>
              {item.status === "translating" ? "Translating…" : item.displayText}
            </Text>
            {item.status === "failed" ? (
              <Text style={styles.note}>Could not translate. Showing original.</Text>
            ) : null}
          </View>
        )}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {blocked ? (
        <Text style={styles.error}>
          {`You can't message ${title} right now.`}
        </Text>
      ) : null}

      <View style={styles.composer}>
        <TextInput
          style={[styles.input, styles.composerInput]}
          placeholder="Message"
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={onSend}
          returnKeyType="send"
          editable={!blocked}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          style={[
            styles.send,
            (!draft.trim() || status !== "open" || blocked) && styles.sendDisabled,
          ]}
          disabled={!draft.trim() || status !== "open" || blocked}
          onPress={onSend}
        >
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>

      <Modal
        visible={confirmingBlock}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!blocking) {
            setConfirmingBlock(false);
          }
        }}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!blocking) {
                setConfirmingBlock(false);
              }
            }}
          />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>Block {title}?</Text>
            <Text style={[styles.dialogBody, webText]}>
              Are you sure you want to block {title}? They will not be able to send you requests
              or messages until you unblock them.
            </Text>
            <View style={styles.dialogRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel block"
                style={[styles.dialogButton, styles.dialogRowButton]}
                disabled={blocking}
                onPress={() => setConfirmingBlock(false)}
              >
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirm block ${title}`}
                style={[styles.dialogButton, styles.dialogRowButton, styles.dangerButton]}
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

      <Modal
        visible={confirmingUnfriend}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!unfriending) {
            setConfirmingUnfriend(false);
          }
        }}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!unfriending) {
                setConfirmingUnfriend(false);
              }
            }}
          />
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text style={[styles.dialogTitle, webText]}>Cancel friendship with {title}?</Text>
            <Text style={[styles.dialogBody, webText]}>
              Are you sure you want to cancel friendship with {title}? This chat will be removed. You
              can send a request again later.
            </Text>
            <View style={styles.dialogRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Keep friendship"
                style={[styles.dialogButton, styles.dialogRowButton]}
                disabled={unfriending}
                onPress={() => setConfirmingUnfriend(false)}
              >
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirm cancel friendship with ${title}`}
                style={[styles.dialogButton, styles.dialogRowButton, styles.dangerButton]}
                disabled={unfriending}
                onPress={() => {
                  void onConfirmUnfriend();
                }}
              >
                <Text style={styles.dangerText}>{unfriending ? "Removing…" : "Remove"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  headerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 8,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    flexShrink: 1,
  },
  blockButton: {
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  blockText: {
    color: colors.danger,
    fontWeight: "700",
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
  status: {
    color: colors.muted,
    fontSize: 13,
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    gap: 8,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  empty: {
    color: colors.muted,
    lineHeight: 22,
  },
  bubble: {
    maxWidth: "80%",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mine: {
    alignSelf: "flex-end",
    backgroundColor: colors.accent,
  },
  theirs: {
    alignSelf: "flex-start",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleText: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
  },
  note: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 6,
  },
  error: {
    color: colors.danger,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  composer: {
    flexDirection: "row",
    gap: 10,
    padding: 16,
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  composerInput: {
    flex: 1,
  },
  send: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  sendDisabled: {
    opacity: 0.45,
  },
  sendText: {
    color: colors.accentText,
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
  dialogRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  dialogRowButton: {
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
  dialogCancelText: {
    color: colors.text,
    fontWeight: "700",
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
