import { File, Paths } from "expo-file-system";
import { MODEL_DOWNLOAD_URL, MODEL_FILE_NAME, MODEL_SHA256 } from "./config";

const MARKER_NAME = `${MODEL_FILE_NAME}.verified`;

export type DownloadProgress = {
  bytesWritten: number;
  totalBytes: number;
};

function modelFile(): File {
  return new File(Paths.document, MODEL_FILE_NAME);
}

function markerFile(): File {
  return new File(Paths.document, MARKER_NAME);
}

function modelPath(file: File): string {
  return file.uri.startsWith("file://") ? file.uri : `file://${file.uri}`;
}

export async function isModelReady(): Promise<boolean> {
  const file = modelFile();
  const marker = markerFile();
  return file.exists && (file.size ?? 0) > 0 && marker.exists;
}

export async function ensureModelFile(
  onProgress?: (progress: DownloadProgress) => void
): Promise<string> {
  const file = modelFile();
  const marker = markerFile();

  if (file.exists && marker.exists && (file.size ?? 0) > 0) {
    return modelPath(file);
  }

  if (file.exists) {
    file.delete();
  }
  if (marker.exists) {
    marker.delete();
  }

  const task = File.createDownloadTask(MODEL_DOWNLOAD_URL, file, {
    onProgress: (data) => {
      onProgress?.({
        bytesWritten: data.bytesWritten,
        totalBytes: data.totalBytes,
      });
    },
  });
  const downloaded = await task.downloadAsync();
  if (!downloaded) {
    throw new Error("Model download did not finish.");
  }

  const digest = await downloaded.digest("SHA-256");
  if (digest.toLowerCase() !== MODEL_SHA256) {
    downloaded.delete();
    throw new Error("Model file failed SHA-256 check. Download it again.");
  }

  if (!marker.exists) {
    marker.create();
  }
  await marker.write(MODEL_SHA256);
  return modelPath(downloaded);
}
