import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useThemedStyles, type Palette } from "../lib/theme";
import {
  ensureReady,
  getTranslateStatus,
  subscribeTranslateStatus,
  translate,
  type TranslateStatus,
} from "../lib/translate/engine";

type Pair = {
  from: string;
  to: string;
  text: string;
};

type RunRow = {
  label: string;
  from: string;
  to: string;
  input: string;
  output: string;
  ms: number;
};

const PAIRS: Pair[] = [
  { from: "en", to: "hi", text: "How are you today?" },
  { from: "hi", to: "en", text: "आज मौसम बहुत अच्छा है।" },
  { from: "en", to: "zh", text: "Please send the report tomorrow." },
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) {
    return "0 B";
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function statusLabel(status: TranslateStatus): string {
  if (status.phase === "downloading") {
    const total = status.totalBytes > 0 ? ` / ${formatBytes(status.totalBytes)}` : "";
    return `Downloading ${formatBytes(status.bytesWritten)}${total}`;
  }
  if (status.phase === "verifying") {
    return "Verifying SHA-256…";
  }
  if (status.phase === "loading") {
    return `Loading model ${Math.round(status.progress)}%`;
  }
  if (status.phase === "ready") {
    return status.gpu ? "Model ready (GPU)" : `Model ready (CPU${status.reasonNoGPU ? `: ${status.reasonNoGPU}` : ""})`;
  }
  if (status.phase === "error") {
    return status.message;
  }
  return "Idle";
}

export default function BenchScreen() {
  const styles = useThemedStyles(createStyles);
  const [status, setStatus] = useState<TranslateStatus>(getTranslateStatus);
  const [log, setLog] = useState<string[]>([]);
  const [rows, setRows] = useState<RunRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [waitingAfterLoad, setWaitingAfterLoad] = useState(false);

  useEffect(() => subscribeTranslateStatus(setStatus), []);

  function append(line: string) {
    console.log(`[TranslateBench] ${line}`);
    setLog((prev) => [...prev, line]);
  }

  async function loadModel() {
    setBusy(true);
    setWaitingAfterLoad(false);
    try {
      append("stage=before_load");
      const ctx = await ensureReady();
      append(`stage=after_load gpu=${ctx.gpu} reasonNoGPU=${ctx.reasonNoGPU}`);
      setWaitingAfterLoad(true);
      append("paused after load — dumpsys meminfo now, then run sentences");
    } catch (error) {
      append(error instanceof Error ? error.message : "Load failed");
    } finally {
      setBusy(false);
    }
  }

  async function runSentences() {
    setBusy(true);
    setWaitingAfterLoad(false);
    const nextRows: RunRow[] = [];
    try {
      append("stage=inference_start");
      for (const pair of PAIRS) {
        for (const pass of ["cold", "warm"] as const) {
          const started = Date.now();
          const output = await translate(pair.text, pair.from, pair.to);
          const ms = Date.now() - started;
          const row: RunRow = {
            label: `${pair.from}->${pair.to} ${pass}`,
            from: pair.from,
            to: pair.to,
            input: pair.text,
            output,
            ms,
          };
          nextRows.push(row);
          append(`${row.label} ${ms}ms :: ${output}`);
        }
      }
      append("stage=inference_end");
      setRows(nextRows);
    } catch (error) {
      append(error instanceof Error ? error.message : "Inference failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <Text style={styles.kicker}>Phase 0</Text>
      <Text style={styles.title}>Hy-MT2 Q4_K_M bench</Text>
      <Text style={styles.note}>
        Temporary screen. Download, load, then translate three short sentences (cold + warm).
        Use adb dumpsys meminfo before load, after load, and during inference.
      </Text>
      <Text style={styles.status}>{statusLabel(status)}</Text>
      {waitingAfterLoad ? <Text style={styles.pause}>Paused after load</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Load translation model"
        style={[styles.button, busy && styles.buttonDisabled]}
        disabled={busy}
        onPress={() => {
          void loadModel();
        }}
      >
        <Text style={styles.buttonText}>{busy ? "Working…" : "1. Download and load"}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Run translation sentences"
        style={[styles.button, styles.secondary, busy && styles.buttonDisabled]}
        disabled={busy}
        onPress={() => {
          void runSentences();
        }}
      >
        <Text style={[styles.buttonText, styles.secondaryText]}>2. Run sentences</Text>
      </Pressable>

      {rows.map((row) => (
        <View key={row.label} style={styles.card}>
          <Text style={styles.cardTitle}>
            {row.label} · {row.ms} ms
          </Text>
          <Text style={styles.cardBody}>{row.input}</Text>
          <Text style={styles.cardBody}>{row.output}</Text>
        </View>
      ))}

      {log.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Log</Text>
          <Text style={styles.log}>{log.join("\n")}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 24,
    gap: 12,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
  },
  kicker: {
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
  },
  note: {
    color: colors.muted,
    lineHeight: 22,
  },
  status: {
    color: colors.text,
    fontWeight: "700",
  },
  pause: {
    color: colors.accent,
  },
  button: {
    marginTop: 8,
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: colors.accentText,
    fontWeight: "700",
  },
  secondaryText: {
    color: colors.text,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  cardTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  cardBody: {
    color: colors.muted,
    lineHeight: 20,
  },
  log: {
    color: colors.muted,
    fontFamily: "monospace",
    fontSize: 12,
    lineHeight: 18,
  },
});
