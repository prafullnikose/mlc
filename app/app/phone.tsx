import { useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { PrimaryButton, SecondaryButton } from "../components/ui/Buttons";
import { Screen } from "../components/ui/Screen";
import { ErrorText, TextField } from "../components/ui/TextField";
import { consumePhoneCode, sendPhoneCode, toE164 } from "../lib/auth/phone";
import { useTheme, webText } from "../lib/theme";

export default function PhoneScreen() {
  const router = useRouter();
  const colors = useTheme();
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
      await consumePhoneCode({ ...challenge, userInputCode: code.trim() });
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      <Text style={[styles.title, { color: colors.text }, webText]}>
        {challenge ? "Verify your number" : "Enter your phone number"}
      </Text>
      <Text style={[styles.lead, { color: colors.muted }, webText]}>
        {challenge
          ? `We sent a 6-digit code to ${phone.trim()}. Enter it below.`
          : "Include your country code, for example +91 98XXXXXXXX. We will text you a verification code."}
      </Text>
      {__DEV__ && !challenge ? (
        <Text style={[styles.devNote, { color: colors.muted }, webText]}>
          Dev: with SMS_PROVIDER=console the code is printed in the backend terminal.
        </Text>
      ) : null}

      <TextField
        label="Phone number"
        placeholder="+91 98XXXXXXXX"
        keyboardType="phone-pad"
        autoComplete="tel"
        value={phone}
        editable={!challenge}
        onChangeText={setPhone}
      />

      {challenge ? (
        <>
          <TextField
            label="Verification code"
            placeholder="6-digit code"
            keyboardType="number-pad"
            value={code}
            onChangeText={setCode}
            autoFocus
          />
          <PrimaryButton
            label={busy ? "Verifying…" : "Verify and continue"}
            accessibilityLabel="Verify and continue"
            disabled={busy || !code.trim()}
            onPress={() => {
              void onVerify();
            }}
          />
          <SecondaryButton
            label="Resend code"
            disabled={busy}
            onPress={() => {
              void onSend();
            }}
          />
          <SecondaryButton
            label="Wrong number?"
            disabled={busy}
            onPress={() => {
              setChallenge(null);
              setCode("");
              setError(null);
            }}
          />
        </>
      ) : (
        <PrimaryButton
          label={busy ? "Sending…" : "Send code"}
          accessibilityLabel="Send code"
          disabled={busy || !phone.trim()}
          onPress={() => {
            void onSend();
          }}
        />
      )}

      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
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
  devNote: {
    fontSize: 12,
    lineHeight: 18,
  },
});
