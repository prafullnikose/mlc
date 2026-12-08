import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTheme, webText } from "../../lib/theme";
import { Avatar } from "./Avatar";

type RowProps = {
  title: string;
  subtitle?: string;
  time?: string;
  unread?: number;
  avatarName?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  right?: ReactNode;
};

/** Full-width chat-list row: avatar, title and subtitle, time and unread badge. */
export function ListRow({
  title,
  subtitle,
  time,
  unread,
  avatarName,
  onPress,
  accessibilityLabel,
  right,
}: RowProps) {
  const colors = useTheme();
  const hasUnread = !!unread && unread > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.card }]}
    >
      <Avatar name={avatarName ?? title} />
      <View style={[styles.body, { borderBottomColor: colors.border }]}>
        <View style={styles.main}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.subtitle, { color: hasUnread ? colors.text : colors.muted }]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ?? (
          <View style={styles.meta}>
            {time ? (
              <Text
                style={[styles.time, { color: hasUnread ? colors.badge : colors.muted }]}
                numberOfLines={1}
              >
                {time}
              </Text>
            ) : null}
            {hasUnread ? (
              <View style={[styles.badge, { backgroundColor: colors.badge }]}>
                <Text style={[styles.badgeText, { color: colors.accentText }]}>
                  {unread > 99 ? "99+" : unread}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </View>
    </Pressable>
  );
}

export function SearchBar({
  value,
  onChangeText,
  placeholder = "Search",
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}) {
  const colors = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: colors.card }]}>
      <Text style={[styles.searchIcon, { color: colors.muted }]}>⌕</Text>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.searchInput, { color: colors.text }]}
      />
    </View>
  );
}

export function Fab({
  label,
  glyph = "+",
  onPress,
}: {
  label: string;
  glyph?: string;
  onPress: () => void;
}) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.fab, { backgroundColor: colors.accent }]}
    >
      <Text style={[styles.fabGlyph, { color: colors.accentText }]}>{glyph}</Text>
    </Pressable>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  const colors = useTheme();
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: colors.text }, webText]}>{title}</Text>
      {body ? <Text style={[styles.emptyBody, { color: colors.muted }, webText]}>{body}</Text> : null}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const colors = useTheme();
  return <Text style={[styles.section, { color: colors.accent }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    gap: 14,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingRight: 16,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 17,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 14,
  },
  meta: {
    alignItems: "flex-end",
    gap: 6,
  },
  time: {
    fontSize: 12,
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    marginHorizontal: 12,
    marginVertical: 8,
    paddingHorizontal: 14,
    gap: 8,
  },
  searchIcon: {
    fontSize: 20,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 16,
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabGlyph: {
    fontSize: 30,
    fontWeight: "500",
    lineHeight: 34,
  },
  empty: {
    padding: 32,
    gap: 8,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  emptyBody: {
    lineHeight: 22,
    textAlign: "center",
  },
  section: {
    fontSize: 14,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 6,
  },
});
