import { useEffect } from "react";
import { StyleSheet, Text } from "react-native";
import { Tabs } from "expo-router/js-tabs";
import { refreshBadgeCounts, useBadgeCounts } from "../../lib/badges";
import { chatKey, recordMessage, totalUnread, usePreviews } from "../../lib/chatStore";
import { connectChat } from "../../lib/socket";
import { doesSessionExist } from "../../lib/session";
import { useTheme } from "../../lib/theme";

const REFRESH_MS = 20000;

function TabGlyph({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={[styles.glyph, { opacity: focused ? 1 : 0.55 }]}>{glyph}</Text>;
}

export default function TabsLayout() {
  const colors = useTheme();
  const previews = usePreviews();
  const counts = useBadgeCounts();

  useEffect(() => {
    let closed = false;
    let socket: ReturnType<typeof connectChat> | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    void doesSessionExist().then((signedIn) => {
      if (closed || !signedIn) {
        return;
      }
      void refreshBadgeCounts();
      timer = setInterval(() => void refreshBadgeCounts(), REFRESH_MS);
      // One socket for the whole tab area records previews and unread counts for every chat.
      socket = connectChat({
        onMessage(message) {
          const key = message.groupId ? chatKey.group(message.groupId) : chatKey.peer(message.from);
          void recordMessage(key, { text: message.text, ts: message.ts, mine: false });
        },
        onEvent() {
          void refreshBadgeCounts();
        },
      });
    });

    return () => {
      closed = true;
      socket?.close();
      if (timer) {
        clearInterval(timer);
      }
    };
  }, []);

  const chatsUnread = totalUnread(previews, "u:");
  const groupsBadge = totalUnread(previews, "g:") + counts.groupInvites;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.header },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.header, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarBadgeStyle: { backgroundColor: colors.badge, color: colors.accentText },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          title: "Chats",
          headerTitle: "Multilingual Chat",
          headerTitleStyle: { color: colors.accent, fontWeight: "700", fontSize: 22 },
          tabBarBadge: chatsUnread > 0 ? chatsUnread : undefined,
          tabBarIcon: ({ focused }) => <TabGlyph glyph="💬" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="groups"
        options={{
          title: "Groups",
          tabBarBadge: groupsBadge > 0 ? groupsBadge : undefined,
          tabBarIcon: ({ focused }) => <TabGlyph glyph="👥" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: "Requests",
          tabBarBadge: counts.requests > 0 ? counts.requests : undefined,
          tabBarIcon: ({ focused }) => <TabGlyph glyph="🔔" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="⚙️" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  glyph: {
    fontSize: 22,
  },
});
