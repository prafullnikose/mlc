import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useTheme, webText } from "../../lib/theme";

type Props = TextInputProps & {
  label?: string;
};

/** Rounded theme-aware text input with an optional label above it. */
export function TextField({ label, style, ...rest }: Props) {
  const colors = useTheme();
  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: colors.muted }]}>{label}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          { backgroundColor: colors.card, borderColor: colors.border, color: colors.text },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  const colors = useTheme();
  if (!children) {
    return null;
  }
  return <Text style={[styles.error, { color: colors.danger }, webText]}>{children}</Text>;
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  error: {
    lineHeight: 20,
  },
});
