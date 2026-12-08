import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../../lib/theme";

type Props = {
  children: ReactNode;
  scroll?: boolean;
  /** Center content vertically (used by welcome-style screens). */
  center?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
};

/** Themed full-screen container that keeps content to a readable width on large screens. */
export function Screen({ children, scroll, center, contentStyle }: Props) {
  const colors = useTheme();
  const inner = [styles.content, center && styles.center, contentStyle];

  if (scroll) {
    return (
      <ScrollView
        style={[styles.fill, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={inner}>{children}</View>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <View style={[styles.fill, inner]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    padding: 24,
    gap: 12,
  },
  center: {
    justifyContent: "center",
  },
});
