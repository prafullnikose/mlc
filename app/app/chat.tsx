import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { blockUser, getChats, unfriend } from "../lib/api";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import {
  connectChat,
  requestSession,
  type IncomingChatMessage,
  type SocketStatus,
} from "../lib/socket";
import { dmConversationId, hasSession, isMlsAvailable } from "../lib/mls";
import { chatKey, recordMessage, setActiveConversation } from "../lib/chatStore";
import { useTheme, webText } from "../lib/theme";
import {
  getTranslateStatus,
  subscribeTranslateStatus,
  translate,
  type TranslateStatus,
} from "../lib/translate/engine";
import { getPreferredLang } from "../lib/translate/prefs";
import { useKeyboardInset } from "../lib/useKeyboardInset";
import { Bubble, ChatHeaderTitle, Composer } from "../components/chat/ChatParts";
import { ConfirmDialog, OverflowMenu } from "../components/ui/Dialogs";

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
  const colors = useTheme();
  const params = useLocalSearchParams<{
    to?: string | string[];
    name?: string | string[];
    chatId?: string | string[];
  }>();
  const peerId = firstParam(params.to).trim();
  const paramChatId = firstParam(params.chatId).trim();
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
  const [chatId, setChatId] = useState(paramChatId);
  const [secure, setSecure] = useState(false);
  const socketRef = useRef<ReturnType<typeof connectChat> | null>(null);
  const listRef = useRef<FlatList<ChatLine>>(null);
  const peerIdRef = useRef(peerId);
  const myLangRef = useRef(myLang);
  const chatIdRef = useRef(chatId);
  const bottomInset = useKeyboardInset();

  useEffect(() => {
    peerIdRef.current = peerId;
    myLangRef.current = myLang;
    chatIdRef.current = chatId;
  }, [peerId, myLang, chatId]);

  // The 1-to-1 MLS session for this chat (the same kind of session a group uses).
  useEffect(() => {
    if (!chatId || !peerId) {
      return;
    }
    const conversationId = dmConversationId(chatId);
    void Promise.resolve(hasSession(conversationId)).then(setSecure);
    if (!hasSession(conversationId)) {
      // Opened without a local session (e.g. app data was cleared): ask the peer to
      // add this device to the MLS session again.
      void requestSession(conversationId, peerId);
    }
  }, [chatId, peerId]);

  useFocusEffect(
    useCallback(() => {
      void getPreferredLang().then(setMyLang);
      if (!peerId) {
        return;
      }
      // Messages arriving while this chat is open are not counted as unread.
      setActiveConversation(chatKey.peer(peerId));
      void getChats()
        .then((data) => {
          const item = data.chats.find((chat) => chat.peerId === peerId);
          if (!item) {
            router.replace("/chats");
            return;
          }
          setBlocked(item.blocked);
          setChatId(item.chatId);
        })
        .catch(() => {
          /* Keep the open chat if the list refresh fails. */
        });
      return () => {
        setActiveConversation(null);
      };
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
        } else if (socketError.code === "decrypt_failed") {
          setError("A message could not be decrypted.");
        } else if (socketError.code === "no_session") {
          setError("Setting up the secure session. A message may have been missed.");
        }
      },
      onEvent(event) {
        if (
          event.type === "session_ready" &&
          chatIdRef.current &&
          event.conversationId === dmConversationId(chatIdRef.current)
        ) {
          setSecure(true);
          setError(null);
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
    const sent = chatId
      ? socketRef.current?.sendMessage(peerId, chatId, text, myLang)
      : "no_session";
    if (sent !== "sent") {
      setError(
        !isMlsAvailable()
          ? "Encrypted messaging is only available in the Android app."
          : sent === "no_session"
            ? "The secure session is still being set up. Try again in a moment."
            : "Not connected. Both accounts need to be online."
      );
      if (sent === "no_session" && chatId) {
        void requestSession(dmConversationId(chatId), peerId);
      }
      return;
    }
    const ts = Date.now();
    const line: ChatLine = {
      id: `${ts}-mine-${Math.random()}`,
      from: me?.internalId ?? "me",
      text,
      displayText: text,
      ts,
      mine: true,
      lang: myLang,
      status: "ready",
    };
    setMessages((prev) => [...prev, line]);
    void recordMessage(chatKey.peer(peerId), { text, ts, mine: true });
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
    <View style={[styles.page, { backgroundColor: colors.wallpaper }]}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <ChatHeaderTitle title={title} subtitle={statusLabel} avatarName={peerName || peerId} />
          ),
          headerRight: () => (
            <OverflowMenu
              items={[
                { label: `Block ${title}`, onPress: () => setConfirmingBlock(true), danger: true },
                { label: "Cancel friendship", onPress: () => setConfirmingUnfriend(true), danger: true },
              ]}
            />
          ),
        }}
      />
      {modelBanner ? (
        <Text style={[styles.banner, { backgroundColor: colors.card, color: colors.muted }]}>
          {modelBanner}
        </Text>
      ) : null}

      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={messages}
        keyExtractor={(item) => item.id}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.muted, backgroundColor: colors.card }, webText]}>
            Messages are end-to-end encrypted and stay on your devices. Both people must be online.
          </Text>
        }
        renderItem={({ item }) => (
          <Bubble
            text={item.status === "translating" ? "Translating…" : item.displayText}
            ts={item.ts}
            mine={item.mine}
            note={item.status === "failed" ? "Could not translate. Showing original." : null}
          />
        )}
      />

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
      {blocked ? (
        <Text style={[styles.error, { color: colors.danger }]}>
          {`You can't message ${title} right now.`}
        </Text>
      ) : null}

      <Composer
        value={draft}
        onChangeText={setDraft}
        onSend={onSend}
        disabled={!draft.trim() || status !== "open" || blocked || !secure}
        inputDisabled={blocked}
        bottomInset={bottomInset}
      />

      <ConfirmDialog
        visible={confirmingBlock}
        title={`Block ${title}?`}
        body={`Are you sure you want to block ${title}? They will not be able to send you requests or messages until you unblock them.`}
        confirmLabel="Block"
        busyLabel="Blocking…"
        busy={blocking}
        danger
        onCancel={() => setConfirmingBlock(false)}
        onConfirm={() => {
          void onConfirmBlock();
        }}
      />
      <ConfirmDialog
        visible={confirmingUnfriend}
        title={`Cancel friendship with ${title}?`}
        body={`Are you sure you want to cancel friendship with ${title}? This chat will be removed. You can send a request again later.`}
        confirmLabel="Remove"
        busyLabel="Removing…"
        busy={unfriending}
        danger
        onCancel={() => setConfirmingUnfriend(false)}
        onConfirm={() => {
          void onConfirmUnfriend();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  banner: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    fontSize: 12,
    textAlign: "center",
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 12,
    gap: 6,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  empty: {
    alignSelf: "center",
    textAlign: "center",
    lineHeight: 20,
    fontSize: 13,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    overflow: "hidden",
  },
  error: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
});
