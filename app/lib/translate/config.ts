export const MODEL_FILE_NAME = "Hy-MT2-1.8B-Q4_K_M.gguf";
export const MODEL_DOWNLOAD_URL =
  "https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q4_K_M.gguf";
export const MODEL_SHA256 = "dc5f44fcf1fa496ee7ad725982c0c8c553a4de00259b53af84c4b89fb0c06699";

export const SAMPLE_TEMPERATURE = 0.7;
export const SAMPLE_TOP_P = 0.6;
export const SAMPLE_TOP_K = 20;
export const SAMPLE_PENALTY_REPEAT = 1.05;
export const SAMPLE_N_PREDICT = 512;
export const MODEL_N_CTX = 2048;

export function translationPrompt(text: string, targetLangName: string): string {
  return `Translate the following text into ${targetLangName}. Note that you should **only output the translated result without any additional explanation**:\n\n${text}`;
}
