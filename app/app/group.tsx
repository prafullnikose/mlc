import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ApiError, getGroup } from "../lib/api";
import type { GroupMember } from "../lib/types";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import {
  connectChat,
  requestSession,
  type IncomingChatMessage,
  type SocketStatus,
} from "../lib/socket";
import {
  createGroupSession,
  groupConversationId,
  hasSession,
  isMlsAvailable,
} from "../lib/mls";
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
import { OverflowMenu } from "../components/ui/Dialogs";

type ChatLine = {
  id: string;
  from: string;
  fromName: string;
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

export default function GroupChatScreen() {
  const router = useRouter();
  const colors = useTheme();
  const params = useLocalSearchParams<{ id?: string | string[]; name?: string | string[] }>();
  const groupId = firstParam(params.id).trim();
  const paramName = firstParam(params.name).trim();
  const { me, ready } = useRequireAuth("group");
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [myLang, setMyLang] = useState("en");
  const [modelStatus, setModelStatus] = useState<TranslateStatus>(getTranslateStatus);
  const [groupName, setGroupName] = useState(paramName);
  const [memberCount, setMemberCount] = useState(0);
  const [secure, setSecure] = useState(false);
  const socketRef = useRef<ReturnType<typeof connectChat> | null>(null);
  const listRef = useRef<FlatList<ChatLine>>(null);
  const groupIdRef = useRef(groupId);
  const myLangRef = useRef(myLang);
  const namesRef = useRef<Record<string, string>>({});
  const myIdRef = useRef<string | null>(null);
  const bottomInset = useKeyboardInset();

  useEffect(() => {
    groupIdRef.current = groupId;
    myLangRef.current = myLang;
  }, [groupId, myLang]);

  useEffect(() => {
    myIdRef.current = me?.internalId ?? null;
  }, [me]);

  const rememberNames = useCallback((members: GroupMember[]) => {
    for (const member of members) {
      namesRef.current[member.userId] = member.username;
    }
  }, []);

  const nameOf = useCallback((userId: string) => {
    return namesRef.current[userId] ?? `${userId.slice(0, 8)}…`;
  }, []);

  const loadGroup = useCallback(async () => {
    if (!groupId) {
      return;
    }
    try {
      const data = await getGroup(groupId);
      setGroupName(data.name);
      setMemberCount(data.members.length);
      rememberNames(data.members);
      setError(null);

      // Groups use the same MLS session logic as 1-to-1 chats.
      const conversationId = groupConversationId(groupId);
      if (hasSession(conversationId)) {
        setSecure(true);
      } else if (data.members.length === 1) {
        // Only member: start the group's MLS session now.
        await createGroupSession(conversationId);
        setSecure(hasSession(conversationId));
      } else {
        // Opened without a local session: ask an existing member (owners first) to add
        // this device again.
        const me = myIdRef.current;
        const host =
          data.members.find((m) => m.userId !== me && m.role === "owner") ??
          data.members.find((m) => m.userId !== me);
        if (host) {
          void requestSession(conversationId, host.userId);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        router.replace("/groups");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load this group.");
    }
  }, [groupId, rememberNames, router]);

  useFocusEffect(
    useCallback(() => {
      void getPreferredLang().then(setMyLang);
      void loadGroup();
      if (!groupId) {
        return;
      }
      // Messages arriving while this group is open are not counted as unread.
      setActiveConversation(chatKey.group(groupId));
      return () => {
        setActiveConversation(null);
      };
    }, [loadGroup, groupId])
  );

  useEffect(() => subscribeTranslateStatus(setModelStatus), []);

  // Once the user is known, make sure this group has a local MLS session.
  useEffect(() => {
    if (!ready || !me) {
      return;
    }
    const timer = setTimeout(() => void loadGroup(), 0);
    return () => clearTimeout(timer);
  }, [ready, me, loadGroup]);

  useEffect(() => {
    if (!ready || !me) {
      return;
    }
    if (!groupId) {
      router.replace("/groups");
    }
  }, [ready, me, groupId, router]);

  useEffect(() => {
    if (!ready || !me || !groupId) {
      return;
    }

    const socket = connectChat({
      onStatus: setStatus,
      onError(socketError) {
        if (socketError.code === "no_group") {
          setError("You're not in this group.");
          router.replace("/groups");
        } else if (socketError.code === "decrypt_failed") {
          setError("A message could not be decrypted.");
        } else if (socketError.code === "no_session") {
          setError("Setting up the secure session. A message may have been missed.");
        }
      },
      onEvent(event) {
        if (event.type === "group_update" && event.groupId === groupIdRef.current) {
          void loadGroup();
        }
        if (
          event.type === "session_ready" &&
          event.conversationId === groupConversationId(groupIdRef.current)
        ) {
          setSecure(true);
          setError(null);
        }
      },
      onMessage(message: IncomingChatMessage) {
        if (message.groupId !== groupIdRef.current) {
          return;
        }
        const id = `${message.ts}-${message.from}-${Math.random()}`;
        const sameLanguage = !message.lang || message.lang === myLangRef.current;
        const line: ChatLine = {
          id,
          from: message.from,
          fromName: nameOf(message.from),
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
                item.id === id ? { ...item, displayText: translated, status: "ready" } : item
              )
            );
          })
          .catch(() => {
            setMessages((prev) =>
              prev.map((item) =>
                item.id === id ? { ...item, displayText: message.text, status: "failed" } : item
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
  }, [ready, me, groupId, loadGroup, nameOf, router]);

  function onSend() {
    const text = draft.trim();
    if (!text || !groupId) {
      return;
    }
    const sent = socketRef.current?.sendGroupMessage(groupId, text, myLang);
    if (sent !== "sent") {
      setError(
        !isMlsAvailable()
          ? "Encrypted messaging is only available in the Android app."
          : sent === "no_session"
            ? "The secure group session is still being set up. Try again in a moment."
            : "Not connected. Everyone in the group needs to be online."
      );
      return;
    }
    const ts = Date.now();
    const line: ChatLine = {
      id: `${ts}-mine-${Math.random()}`,
      from: me?.internalId ?? "me",
      fromName: me?.username ?? "me",
      text,
      displayText: text,
      ts,
      mine: true,
      lang: myLang,
      status: "ready",
    };
    setMessages((prev) => [...prev, line]);
    void recordMessage(chatKey.group(groupId), { text, ts, mine: true });
    setDraft("");
    setError(null);
  }

  if (!ready || !me || !groupId) {
    return <AuthLoading />;
  }

  const title = groupName || "Group";
  const statusLabel =
    status === "open" ? "Live" : status === "connecting" ? "Connecting…" : "Disconnected";
  const modelBanner = modelBannerText(modelStatus);
  const memberLabel = memberCount === 1 ? "1 member" : `${memberCount} members`;

  function openMembers() {
    router.push({
      pathname: "/group-members",
      params: { id: groupId, name: title },
    });
  }

  return (
    <View style={[styles.page, { backgroundColor: colors.wallpaper }]}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <ChatHeaderTitle
              title={title}
              subtitle={`${statusLabel} · ${memberLabel}`}
              avatarName={title}
              onPress={openMembers}
            />
          ),
          headerRight: () => <OverflowMenu items={[{ label: "Members", onPress: openMembers }]} />,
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
            Messages are end-to-end encrypted and stay on your devices. Everyone in the group must be online.
          </Text>
        }
        renderItem={({ item }) => (
          <Bubble
            text={item.status === "translating" ? "Translating…" : item.displayText}
            ts={item.ts}
            mine={item.mine}
            sender={item.mine ? undefined : item.fromName}
            note={item.status === "failed" ? "Could not translate. Showing original." : null}
          />
        )}
      />

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <Composer
        value={draft}
        onChangeText={setDraft}
        onSend={onSend}
        disabled={!draft.trim() || status !== "open" || !secure}
        bottomInset={bottomInset}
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
