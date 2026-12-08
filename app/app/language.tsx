import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { AuthLoading, useRequireAuth } from "../lib/useRequireAuth";
import { useThemedStyles, type Palette } from "../lib/theme";
import { LANGUAGES, languageName } from "../lib/translate/languages";
import { getPreferredLang, setPreferredLang } from "../lib/translate/prefs";
import {
  ensureReady,
  getTranslateStatus,
  subscribeTranslateStatus,
  type TranslateStatus,
} from "../lib/translate/engine";

function formatBytes(bytes: number): string {
  if (bytes <= 0) {
    return "0 B";
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function modelStatusLabel(status: TranslateStatus): string {
  if (status.phase === "downloading") {
    const total = status.totalBytes > 0 ? ` / ${formatBytes(status.totalBytes)}` : "";
    return `Downloading ${formatBytes(status.bytesWritten)}${total}`;
  }
  if (status.phase === "verifying") {
    return "Verifying model…";
  }
  if (status.phase === "loading") {
    return `Loading model ${Math.round(status.progress)}%`;
  }
  if (status.phase === "ready") {
    return "Translation model ready on this device";
  }
  if (status.phase === "error") {
    return status.message;
  }
  return "Model downloads the first time a message needs translating";
}

export default function LanguageScreen() {
  const styles = useThemedStyles(createStyles);
  const { me, ready } = useRequireAuth("language");
  const [lang, setLang] = useState<string | null>(null);
  const [status, setStatus] = useState<TranslateStatus>(getTranslateStatus);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPreferredLang().then(setLang);
  }, []);

  useEffect(() => subscribeTranslateStatus(setStatus), []);

  async function onSelect(code: string) {
    await setPreferredLang(code);
    setLang(code);
  }

  if (!ready || !me || !lang) {
    return <AuthLoading />;
  }

  return (
    <View style={styles.page}>
      <Text style={styles.lead}>
        Messages you send are tagged as {languageName(lang)}. Incoming messages are translated on this
        phone into {languageName(lang)}.
      </Text>
      <Text style={styles.meta}>{modelStatusLabel(status)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Download translation model"
        style={[styles.download, busy && styles.buttonDisabled]}
        disabled={busy || status.phase === "ready"}
        onPress={() => {
          setBusy(true);
          void ensureReady().finally(() => setBusy(false));
        }}
      >
        <Text style={styles.downloadText}>
          {status.phase === "ready" ? "Model is on this device" : busy ? "Working…" : "Download model now"}
        </Text>
      </Pressable>
      <FlatList
        data={LANGUAGES}
        keyExtractor={(item) => item.code}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const selected = item.code === lang;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.name}
              accessibilityState={{ selected }}
              style={[styles.row, selected && styles.rowSelected]}
              onPress={() => {
                void onSelect(item.code);
              }}
            >
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.code}>{selected ? "✓" : item.code}</Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    lead: {
      color: colors.muted,
      paddingHorizontal: 16,
      paddingTop: 12,
      lineHeight: 22,
    },
    meta: {
      color: colors.text,
      paddingHorizontal: 16,
      paddingTop: 8,
    },
    download: {
      marginHorizontal: 16,
      marginTop: 12,
      marginBottom: 8,
      backgroundColor: colors.accent,
      borderRadius: 999,
      paddingVertical: 12,
      alignItems: "center",
    },
    downloadText: {
      color: colors.accentText,
      fontWeight: "700",
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    list: {
      paddingVertical: 8,
    },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowSelected: {
      backgroundColor: colors.card,
    },
    name: {
      color: colors.text,
      fontSize: 16,
    },
    code: {
      color: colors.accent,
      fontFamily: "monospace",
    },
  });
