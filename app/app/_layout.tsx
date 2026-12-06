import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { initAuth } from "../lib/session";
import { colors } from "../lib/theme";

initAuth();

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: "Sign in" }} />
        <Stack.Screen name="phone" options={{ title: "Phone number" }} />
        <Stack.Screen name="connect" options={{ title: "Connect accounts", headerBackVisible: false }} />
        <Stack.Screen name="username" options={{ title: "Choose a username", headerBackVisible: false }} />
        <Stack.Screen name="home" options={{ title: "Multilingual Chat", headerBackVisible: false }} />
        <Stack.Screen name="settings" options={{ title: "Language" }} />
        <Stack.Screen name="bench" options={{ title: "Translation bench" }} />
        <Stack.Screen name="find" options={{ title: "Find someone" }} />
        <Stack.Screen name="requests" options={{ title: "Requests" }} />
        <Stack.Screen name="chats" options={{ title: "Chats" }} />
        <Stack.Screen name="chat" options={{ title: "Chat" }} />
        <Stack.Screen name="groups" options={{ title: "Groups" }} />
        <Stack.Screen name="group" options={{ title: "Group" }} />
        <Stack.Screen name="group-members" options={{ title: "Members" }} />
        <Stack.Screen name="blocked" options={{ title: "Blocked" }} />
        <Stack.Screen name="auth/callback/google" options={{ title: "Signing in" }} />
        <Stack.Screen name="auth/callback/apple" options={{ title: "Signing in" }} />
      </Stack>
    </>
  );
}
