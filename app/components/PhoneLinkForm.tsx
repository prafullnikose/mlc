import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { linkPhoneCode, sendPhoneCode, toE164 } from "../lib/auth/phone";
import { colors, webText } from "../lib/theme";

export function PhoneLinkForm({ onLinked }: { onLinked: () => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<{ challengeId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  async function onSend() {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setError(null);
    setBusy(true);
    try {
      const e164 = toE164(phone);
      const next = await sendPhoneCode(e164);
      setChallenge(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function onVerify() {
    if (!challenge) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await linkPhoneCode({ ...challenge, userInputCode: code.trim() });
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.block}>
      <TextInput
        style={styles.input}
        placeholder="+91 98XXXXXXXX"
        placeholderTextColor={colors.muted}
        keyboardType="phone-pad"
        autoComplete="tel"
        value={phone}
        onChangeText={setPhone}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send code"
        style={styles.button}
        disabled={busy}
        onPress={onSend}
      >
        <Text style={[styles.buttonText, webText]}>{busy && !challenge ? "Sending…" : "Send code"}</Text>
      </Pressable>
      {challenge ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="6-digit code"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            value={code}
            onChangeText={setCode}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Verify phone"
            style={styles.button}
            disabled={busy}
            onPress={onVerify}
          >
            <Text style={[styles.buttonText, webText]}>{busy ? "Verifying…" : "Verify phone"}</Text>
          </Pressable>
        </>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 12,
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
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: {
    color: colors.accentText,
    fontWeight: "700",
    fontSize: 16,
  },
  error: {
    color: colors.danger,
  },
});
