import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { initAuth } from "../lib/session";
import { useTheme } from "../lib/theme";

initAuth();

export default function RootLayout() {
  const colors = useTheme();

  return (
    <>
      <StatusBar style={colors.isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.header },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="phone" options={{ title: "", headerStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="connect" options={{ headerShown: false }} />
        <Stack.Screen name="username" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="home" options={{ headerShown: false }} />
        <Stack.Screen name="language" options={{ title: "Language" }} />
        <Stack.Screen name="bench" options={{ title: "Translation bench" }} />
        <Stack.Screen name="find" options={{ title: "New chat" }} />
        <Stack.Screen name="chat" options={{ title: "Chat" }} />
        <Stack.Screen name="group" options={{ title: "Group" }} />
        <Stack.Screen name="group-members" options={{ title: "Members" }} />
        <Stack.Screen name="blocked" options={{ title: "Blocked accounts" }} />
        <Stack.Screen name="auth/callback/google" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback/apple" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
