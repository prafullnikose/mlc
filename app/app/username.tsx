import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Avatar } from "../components/ui/Avatar";
import { PrimaryButton, SecondaryButton } from "../components/ui/Buttons";
import { Screen } from "../components/ui/Screen";
import { ErrorText, TextField } from "../components/ui/TextField";
import { ApiError, checkUsername, claimUsername, generateUsernames } from "../lib/api";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { useTheme, webText } from "../lib/theme";
import { useKeyboardInset } from "../lib/useKeyboardInset";

export default function UsernameScreen() {
  const router = useRouter();
  const colors = useTheme();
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
    <View style={[styles.fill, { paddingBottom: bottomInset, backgroundColor: colors.bg }]}>
      <Screen scroll contentStyle={styles.content}>
        <Text style={[styles.title, { color: colors.text }, webText]}>Profile info</Text>
        <Text style={[styles.lead, { color: colors.muted }, webText]}>
          Pick a public username. Your account also gets a permanent internal ID that never changes.
        </Text>

        <View style={styles.avatarWrap}>
          <Avatar name={username.trim() || displayName.trim() || "?"} size={96} />
        </View>

        <TextField
          label="Name or nickname"
          placeholder="Your first name or nickname"
          autoCapitalize="words"
          autoCorrect={false}
          value={displayName}
          onChangeText={setDisplayName}
        />
        <TextField
          label="Username"
          placeholder="username"
          autoCapitalize="none"
          autoCorrect={false}
          value={username}
          onChangeText={(value) => {
            setUsername(value);
            setSelectedGenerated(null);
          }}
        />

        <View style={styles.row}>
          <SecondaryButton
            label={busy === "check" ? "Checking…" : "Check availability"}
            accessibilityLabel="Check availability"
            disabled={busy !== null}
            style={styles.rowButton}
            onPress={() => {
              void onCheck();
            }}
          />
          <SecondaryButton
            label={busy === "generate" ? "Generating…" : "Generate for me"}
            accessibilityLabel="Generate for me"
            disabled={busy !== null || !displayName.trim()}
            style={styles.rowButton}
            onPress={() => {
              void onGenerate();
            }}
          />
        </View>

        {status ? <Text style={[styles.status, { color: colors.text }, webText]}>{status}</Text> : null}

        {suggestions.length > 0 ? (
          <View style={styles.chips}>
            {suggestions.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`Use ${name}`}
                style={[styles.chip, { backgroundColor: colors.chip }]}
                onPress={() => setUsername(name)}
              >
                <Text style={{ color: colors.text }}>{name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {generated.length > 0 ? (
          <View style={styles.generated}>
            <Text style={[styles.status, { color: colors.text }, webText]}>
              Variants of {displayName.trim() || "your name"} (pre-checked). Tap one to use it.
            </Text>
            {generated.map((name) => {
              const selected = selectedGenerated === name || username === name;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.choice,
                    { backgroundColor: colors.card, borderColor: selected ? colors.accent : colors.border },
                  ]}
                  onPress={() => {
                    setSelectedGenerated(name);
                    setUsername(name);
                  }}
                >
                  <Text style={[styles.choiceMark, { color: colors.accent }]}>{selected ? "●" : "○"}</Text>
                  <Text style={{ color: colors.text }}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <ErrorText>{error}</ErrorText>

        <PrimaryButton
          label={busy === "claim" ? "Saving…" : "Continue"}
          accessibilityLabel="Continue"
          disabled={!canClaim}
          style={styles.cta}
          onPress={() => {
            void onClaim();
          }}
        />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    paddingTop: 48,
    gap: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
  },
  lead: {
    lineHeight: 22,
    fontSize: 15,
  },
  avatarWrap: {
    alignItems: "center",
    paddingVertical: 8,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  rowButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingHorizontal: 8,
  },
  status: {
    lineHeight: 20,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  generated: {
    gap: 8,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
  },
  choiceMark: {
    width: 20,
  },
  cta: {
    marginTop: 8,
  },
});
