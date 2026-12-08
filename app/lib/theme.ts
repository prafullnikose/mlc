import { useMemo } from "react";
import { useColorScheme, type TextStyle } from "react-native";

export type Palette = {
  bg: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  danger: string;
  chip: string;
  header: string;
  badge: string;
  inputBg: string;
  wallpaper: string;
  bubbleMine: string;
  bubbleTheirs: string;
  bubbleText: string;
  overlay: string;
  isDark: boolean;
};

export const darkColors: Palette = {
  bg: "#111b21",
  card: "#202c33",
  border: "#2a3942",
  text: "#e9edef",
  muted: "#8696a0",
  accent: "#00a884",
  accentText: "#04130f",
  danger: "#f2727f",
  chip: "#233138",
  header: "#1f2c34",
  badge: "#00a884",
  inputBg: "#2a3942",
  wallpaper: "#0b141a",
  bubbleMine: "#005c4b",
  bubbleTheirs: "#202c33",
  bubbleText: "#e9edef",
  overlay: "rgba(0, 0, 0, 0.6)",
  isDark: true,
};

export const lightColors: Palette = {
  bg: "#ffffff",
  card: "#f0f2f5",
  border: "#e1e5e8",
  text: "#111b21",
  muted: "#667781",
  accent: "#008069",
  accentText: "#ffffff",
  danger: "#d93a49",
  chip: "#e7f0ee",
  header: "#ffffff",
  badge: "#25d366",
  inputBg: "#ffffff",
  wallpaper: "#efeae2",
  bubbleMine: "#d9fdd3",
  bubbleTheirs: "#ffffff",
  bubbleText: "#111b21",
  overlay: "rgba(0, 0, 0, 0.45)",
  isDark: false,
};

/** Palette that follows the device light/dark setting. */
export function useTheme(): Palette {
  return useColorScheme() === "light" ? lightColors : darkColors;
}

/** Builds a StyleSheet for the active palette. Pass a module-level factory so it stays stable. */
export function useThemedStyles<T>(factory: (colors: Palette) => T): T {
  const colors = useTheme();
  return useMemo(() => factory(colors), [colors, factory]);
}

/** Keeps line breaks on web. React Native's TextStyle type does not list `whiteSpace`. */
export const webText = { whiteSpace: "pre-wrap" } as unknown as TextStyle;
