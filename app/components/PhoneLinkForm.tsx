import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { linkPhoneCode, sendPhoneCode, toE164 } from "../lib/auth/phone";
import { PrimaryButton } from "./ui/Buttons";
import { ErrorText, TextField } from "./ui/TextField";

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
      <TextField
        placeholder="+91 98XXXXXXXX"
        keyboardType="phone-pad"
        autoComplete="tel"
        value={phone}
        onChangeText={setPhone}
      />
      <PrimaryButton
        label={busy && !challenge ? "Sending…" : challenge ? "Resend code" : "Send code"}
        accessibilityLabel="Send code"
        disabled={busy}
        onPress={() => {
          void onSend();
        }}
      />
      {challenge ? (
        <>
          <TextField
            placeholder="6-digit code"
            keyboardType="number-pad"
            value={code}
            onChangeText={setCode}
          />
          <PrimaryButton
            label={busy ? "Verifying…" : "Verify phone"}
            accessibilityLabel="Verify phone"
            disabled={busy}
            onPress={() => {
              void onVerify();
            }}
          />
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 12,
  },
});
