import { StyleSheet, Text, View } from "react-native";
import { avatarColor, initials } from "../../lib/format";

type Props = {
  name: string;
  size?: number;
};

/** Round initials avatar with a color derived from the name. */
export function Avatar({ name, size = 48 }: Props) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(name) },
      ]}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.38) }]}>{initials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    color: "#ffffff",
    fontWeight: "700",
  },
});
