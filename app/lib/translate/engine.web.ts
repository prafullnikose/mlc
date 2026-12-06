export type TranslateStatus =
  | { phase: "idle" }
  | { phase: "downloading"; bytesWritten: number; totalBytes: number }
  | { phase: "verifying" }
  | { phase: "loading"; progress: number }
  | { phase: "ready"; gpu: boolean; reasonNoGPU: string }
  | { phase: "error"; message: string };

const unavailable = new Error("On-device translation is only available on Android.");

export function getTranslateStatus(): TranslateStatus {
  return { phase: "idle" };
}

export function subscribeTranslateStatus(listener: (status: TranslateStatus) => void): () => void {
  listener({ phase: "idle" });
  return () => undefined;
}

export async function ensureReady(): Promise<never> {
  throw unavailable;
}

export async function translate(_text: string, _from: string, _to: string): Promise<never> {
  throw unavailable;
}
