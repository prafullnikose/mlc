import { StyleSheet, View } from "react-native";
import { useTheme } from "../../lib/theme";

type Props = {
  size?: number;
};

/**
 * Placeholder logo mark (a speech bubble in a green circle).
 * Replace the body of this component with the real logo when it is ready.
 */
export function Logo({ size = 96 }: Props) {
  const colors = useTheme();
  const bubble = size * 0.5;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent },
      ]}
    >
      <View
        style={{
          width: bubble,
          height: bubble * 0.78,
          borderRadius: bubble * 0.22,
          backgroundColor: "#ffffff",
        }}
      />
      <View
        style={{
          position: "absolute",
          width: bubble * 0.22,
          height: bubble * 0.22,
          backgroundColor: "#ffffff",
          left: size * 0.32,
          top: size * 0.5 + bubble * 0.3,
          transform: [{ rotate: "45deg" }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
  },
});
