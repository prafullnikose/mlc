import type { DownloadProgress } from "./download";

export type { DownloadProgress };

export async function isModelReady(): Promise<boolean> {
  return false;
}

export async function ensureModelFile(
  _onProgress?: (progress: DownloadProgress) => void
): Promise<string> {
  throw new Error("On-device translation is only available on Android.");
}
