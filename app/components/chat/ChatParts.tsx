import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { formatClock } from "../../lib/format";
import { useTheme, webText } from "../../lib/theme";
import { Avatar } from "../ui/Avatar";

type BubbleProps = {
  text: string;
  ts: number;
  mine: boolean;
  sender?: string;
  note?: string | null;
};

/** One chat message bubble with an optional sender name, note and clock time. */
export function Bubble({ text, ts, mine, sender, note }: BubbleProps) {
  const colors = useTheme();
  return (
    <View
      style={[
        styles.bubble,
        mine ? styles.mine : styles.theirs,
        {
          backgroundColor: mine ? colors.bubbleMine : colors.bubbleTheirs,
          borderTopRightRadius: mine ? 4 : 16,
          borderTopLeftRadius: mine ? 16 : 4,
        },
      ]}
    >
      {sender ? <Text style={[styles.sender, { color: colors.accent }]}>@{sender}</Text> : null}
      <Text style={[styles.text, { color: colors.bubbleText }, webText]}>{text}</Text>
      {note ? <Text style={[styles.note, { color: colors.muted }]}>{note}</Text> : null}
      <Text style={[styles.time, { color: colors.muted }]}>{formatClock(ts)}</Text>
    </View>
  );
}

type ComposerProps = {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  disabled: boolean;
  inputDisabled?: boolean;
  bottomInset: number;
};

/** Rounded message input with a circular send button. */
export function Composer({
  value,
  onChangeText,
  onSend,
  disabled,
  inputDisabled,
  bottomInset,
}: ComposerProps) {
  const colors = useTheme();
  return (
    <View style={[styles.composer, { paddingBottom: 8 + bottomInset }]}>
      <TextInput
        style={[styles.input, { backgroundColor: colors.inputBg, color: colors.text }]}
        placeholder="Message"
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSend}
        returnKeyType="send"
        editable={!inputDisabled}
        multiline={false}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send message"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onSend}
        style={[styles.send, { backgroundColor: colors.accent }, disabled && styles.sendDisabled]}
      >
        <Text style={[styles.sendGlyph, { color: colors.accentText }]}>➤</Text>
      </Pressable>
    </View>
  );
}

type HeaderTitleProps = {
  title: string;
  subtitle: string;
  avatarName: string;
  onPress?: () => void;
};

/** Avatar plus name and status line, used as the chat screen header title. */
export function ChatHeaderTitle({ title, subtitle, avatarName, onPress }: HeaderTitleProps) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "header"}
      accessibilityLabel={title}
      disabled={!onPress}
      onPress={onPress}
      style={styles.headerTitle}
    >
      <Avatar name={avatarName} size={38} />
      <View style={styles.headerText}>
        <Text style={[styles.headerName, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.headerStatus, { color: colors.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: "80%",
    minWidth: 72,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  mine: {
    alignSelf: "flex-end",
  },
  theirs: {
    alignSelf: "flex-start",
  },
  sender: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 3,
  },
  text: {
    fontSize: 16,
    lineHeight: 22,
  },
  note: {
    fontSize: 12,
    marginTop: 4,
  },
  time: {
    fontSize: 11,
    alignSelf: "flex-end",
    marginTop: 2,
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  input: {
    flex: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    fontSize: 16,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: {
    opacity: 0.45,
  },
  sendGlyph: {
    fontSize: 18,
  },
  headerTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: 240,
  },
  headerText: {
    flexShrink: 1,
  },
  headerName: {
    fontSize: 17,
    fontWeight: "700",
  },
  headerStatus: {
    fontSize: 12,
  },
});
