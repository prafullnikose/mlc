import { useCallback, useState, type ReactElement } from "react";
import { useRouter } from "expo-router";
import { ConfirmDialog } from "../components/ui/Dialogs";
import { resetBadgeCounts } from "./badges";
import { signOutGoogle } from "./auth/google";
import { clearPreviews } from "./chatStore";
import { resetMls } from "./mls";
import { signOut } from "./session";

/** Shared sign-out flow: a confirmation dialog, then session cleanup and a return to sign-in. */
export function useSignOut(): { request: () => void; dialog: ReactElement } {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useCallback(() => setConfirming(true), []);

  async function onConfirm() {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await signOut();
      await signOutGoogle();
      await clearPreviews();
      // Drop this device's MLS identity and sessions; the next account gets a fresh one.
      await resetMls();
      resetBadgeCounts();
      setConfirming(false);
      router.replace("/sign-in");
    } finally {
      setBusy(false);
    }
  }

  const dialog = (
    <ConfirmDialog
      visible={confirming}
      title="Sign out?"
      body="You will need to sign in again to use this account. Chat previews and encryption keys stored on this device will be cleared."
      confirmLabel="Sign out"
      busyLabel="Signing out…"
      busy={busy}
      danger
      onCancel={() => setConfirming(false)}
      onConfirm={() => {
        void onConfirm();
      }}
    />
  );

  return { request, dialog };
}
