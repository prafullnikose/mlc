import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { ApiError, getGroup } from "../lib/api";
import type { GroupMember } from "../lib/types";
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
  const navigation = useNavigation();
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
  const socketRef = useRef<ReturnType<typeof connectChat> | null>(null);
  const listRef = useRef<FlatList<ChatLine>>(null);
  const groupIdRef = useRef(groupId);
  const myLangRef = useRef(myLang);
  const namesRef = useRef<Record<string, string>>({});
  const bottomInset = useKeyboardInset();

  groupIdRef.current = groupId;
  myLangRef.current = myLang;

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
    }, [loadGroup])
  );

  useEffect(() => {
    navigation.setOptions({ title: groupName || "Group" });
  }, [navigation, groupName]);

  useEffect(() => subscribeTranslateStatus(setModelStatus), []);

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
        }
      },
      onEvent(event) {
        if (event.type === "group_update" && event.groupId === groupIdRef.current) {
          void loadGroup();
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
    if (!sent) {
      setError("Not connected. Everyone in the group needs to be online.");
      return;
    }
    const line: ChatLine = {
      id: `${Date.now()}-mine-${Math.random()}`,
      from: me?.internalId ?? "me",
      fromName: me?.username ?? "me",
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

  if (!ready || !me || !groupId) {
    return <AuthLoading />;
  }

  const title = groupName || "Group";
  const statusLabel =
    status === "open" ? "Live" : status === "connecting" ? "Connecting…" : "Disconnected";
  const modelBanner = modelBannerText(modelStatus);
  const memberLabel = memberCount === 1 ? "1 member" : `${memberCount} members`;

  return (
    <View style={[styles.page, { paddingBottom: bottomInset }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open group members"
            style={styles.membersButton}
            onPress={() =>
              router.push({
                pathname: "/group-members",
                params: { id: groupId, name: title },
              })
            }
          >
            <Text style={styles.membersText}>Members</Text>
          </Pressable>
        </View>
        <Text style={styles.status}>
          {statusLabel} · {memberLabel} · you are {me.username ? `@${me.username}` : me.internalId}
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
            Messages stay in this session only. Everyone in the group must be online.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
            {item.mine ? null : <Text style={styles.sender}>@{item.fromName}</Text>}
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

      <View style={styles.composer}>
        <TextInput
          style={[styles.input, styles.composerInput]}
          placeholder="Message"
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={onSend}
          returnKeyType="send"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          style={[styles.send, (!draft.trim() || status !== "open") && styles.sendDisabled]}
          disabled={!draft.trim() || status !== "open"}
          onPress={onSend}
        >
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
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
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    flexShrink: 1,
  },
  membersButton: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  membersText: {
    color: colors.text,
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
  sender: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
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
});
