import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { useTheme, webText } from "../../lib/theme";

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({ label, onPress, disabled, accessibilityLabel, style }: Props) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.base, { backgroundColor: colors.accent }, disabled && styles.disabled, style]}
    >
      <Text style={[styles.text, { color: colors.accentText }, webText]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress, disabled, accessibilityLabel, style }: Props) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.base,
        { backgroundColor: "transparent", borderColor: colors.border, borderWidth: 1 },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.text, { color: colors.text }, webText]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DangerButton({ label, onPress, disabled, accessibilityLabel, style }: Props) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.base, { backgroundColor: colors.danger }, disabled && styles.disabled, style]}
    >
      <Text style={[styles.text, { color: colors.accentText }, webText]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontWeight: "700",
    fontSize: 16,
  },
  disabled: {
    opacity: 0.45,
  },
});
