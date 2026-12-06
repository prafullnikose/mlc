import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiError, checkUsername, claimUsername, generateUsernames } from "../lib/api";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { colors, webText } from "../lib/theme";
import { useKeyboardInset } from "../lib/useKeyboardInset";

export default function UsernameScreen() {
  const router = useRouter();
  const { ready } = useRequireAuth("username");
  const bottomInset = useKeyboardInset();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [generated, setGenerated] = useState<string[]>([]);
  const [selectedGenerated, setSelectedGenerated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "generate" | "claim" | null>(null);

  async function onCheck() {
    setError(null);
    setBusy("check");
    try {
      const result = await checkUsername(username);
      if (result.available) {
        setSuggestions([]);
        setStatus(`${result.username} is available.`);
      } else {
        setSuggestions(result.suggestions ?? []);
        setStatus("That username is taken. Try one of these:");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check that username.");
    } finally {
      setBusy(null);
    }
  }

  async function onGenerate() {
    const seed = displayName.trim();
    if (!seed) {
      setError("Enter a name or nickname first.");
      return;
    }
    setError(null);
    setBusy("generate");
    try {
      const result = await generateUsernames(seed);
      setGenerated(result.usernames);
      setSelectedGenerated(result.usernames[0] ?? null);
      if (result.usernames[0]) {
        setUsername(result.usernames[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate usernames.");
    } finally {
      setBusy(null);
    }
  }

  async function onClaim() {
    setError(null);
    setBusy("claim");
    try {
      await claimUsername(username);
      router.replace("/home");
    } catch (err) {
      if (err instanceof ApiError && err.suggestions?.length) {
        setSuggestions(err.suggestions);
        setStatus("That username is taken. Try one of these:");
      }
      setError(err instanceof Error ? err.message : "Could not claim that username.");
    } finally {
      setBusy(null);
    }
  }

  const canClaim = Boolean(username.trim()) && busy === null;

  if (!ready) {
    return <AuthLoading />;
  }

  return (
    <ScrollView
      style={[styles.page, { marginBottom: bottomInset }]}
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.content}>
      <Text style={[styles.lead, webText]}>
        Pick a public username. Your account also gets a permanent internal ID that never changes.
      </Text>
      <Text style={styles.label}>Name or nickname</Text>
      <TextInput
        style={styles.input}
        placeholder="Your first name or nickname"
        placeholderTextColor={colors.muted}
        autoCapitalize="words"
        autoCorrect={false}
        value={displayName}
        onChangeText={setDisplayName}
      />
      <Text style={styles.label}>Username</Text>
      <TextInput
        style={styles.input}
        placeholder="username"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        value={username}
        onChangeText={(value) => {
          setUsername(value);
          setSelectedGenerated(null);
        }}
      />
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Check availability"
          style={[styles.button, styles.rowButton]}
          disabled={busy !== null}
          onPress={onCheck}
        >
          <Text style={styles.buttonText} numberOfLines={1}>
            {busy === "check" ? "Checking…" : "Check availability"}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate for me"
          style={[
            styles.button,
            styles.rowButton,
            styles.secondary,
            !displayName.trim() && styles.buttonDisabled,
          ]}
          disabled={busy !== null}
          onPress={onGenerate}
        >
          <Text style={[styles.buttonText, styles.secondaryText]} numberOfLines={1}>
            {busy === "generate" ? "Generating…" : "Generate for me"}
          </Text>
        </Pressable>
      </View>

      {status ? <Text style={styles.status}>{status}</Text> : null}

      {suggestions.length > 0 ? (
        <View style={styles.chips}>
          {suggestions.map((name) => (
            <Pressable key={name} style={styles.chip} onPress={() => setUsername(name)}>
              <Text style={styles.chipText}>{name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {generated.length > 0 ? (
        <View style={styles.generated}>
          <Text style={styles.status}>
            Variants of {displayName.trim() || "your name"} (pre-checked). Tap one to use it.
          </Text>
          {generated.map((name) => {
            const selected = selectedGenerated === name || username === name;
            return (
              <Pressable
                key={name}
                style={[styles.choice, selected && styles.choiceSelected]}
                onPress={() => {
                  setSelectedGenerated(name);
                  setUsername(name);
                }}
              >
                <Text style={styles.choiceMark}>{selected ? "☑" : "☐"}</Text>
                <Text style={styles.chipText}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue"
        style={[styles.button, !canClaim && styles.buttonDisabled]}
        disabled={!canClaim}
        onPress={onClaim}
      >
        <Text style={styles.buttonText}>{busy === "claim" ? "Saving…" : "Continue"}</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scroll: {
    flexGrow: 1,
    padding: 24,
  },
  content: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    gap: 12,
  },
  lead: {
    color: colors.muted,
    lineHeight: 22,
  },
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
  },
  rowButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: colors.accentText,
    fontWeight: "700",
    textAlign: "center",
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: {
    color: colors.text,
  },
  status: {
    color: colors.text,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    backgroundColor: colors.chip,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    color: colors.text,
  },
  generated: {
    gap: 8,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceSelected: {
    borderColor: colors.accent,
  },
  choiceMark: {
    color: colors.accent,
    width: 20,
  },
  error: {
    color: colors.danger,
  },
});
