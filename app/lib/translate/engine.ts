import { initLlama, type LlamaContext } from "llama.rn";
import {
  MODEL_N_CTX,
  SAMPLE_N_PREDICT,
  SAMPLE_PENALTY_REPEAT,
  SAMPLE_TEMPERATURE,
  SAMPLE_TOP_K,
  SAMPLE_TOP_P,
  translationPrompt,
} from "./config";
import { ensureModelFile, type DownloadProgress } from "./download";
import { isSupportedLang, languageName } from "./languages";

const LOG = "TranslateEngine";

export type TranslateStatus =
  | { phase: "idle" }
  | { phase: "downloading"; bytesWritten: number; totalBytes: number }
  | { phase: "verifying" }
  | { phase: "loading"; progress: number }
  | { phase: "ready"; gpu: boolean; reasonNoGPU: string }
  | { phase: "error"; message: string };

type Listener = (status: TranslateStatus) => void;

let status: TranslateStatus = { phase: "idle" };
let context: LlamaContext | null = null;
let readyPromise: Promise<LlamaContext> | null = null;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<Listener>();

function normalizeProgress(progress: number): number {
  return progress <= 1 ? progress * 100 : progress;
}

function setStatus(next: TranslateStatus): void {
  status = next;
  for (const listener of listeners) {
    listener(next);
  }
}

export function getTranslateStatus(): TranslateStatus {
  return status;
}

export function subscribeTranslateStatus(listener: Listener): () => void {
  listeners.add(listener);
  listener(status);
  return () => {
    listeners.delete(listener);
  };
}

async function loadContext(): Promise<LlamaContext> {
  if (context) {
    return context;
  }
  if (readyPromise) {
    return readyPromise;
  }

  readyPromise = (async () => {
    console.log(`[${LOG}] preparing model`);
    setStatus({ phase: "downloading", bytesWritten: 0, totalBytes: 0 });
    const model = await ensureModelFile((progress: DownloadProgress) => {
      setStatus({
        phase: "downloading",
        bytesWritten: progress.bytesWritten,
        totalBytes: progress.totalBytes,
      });
    });
    setStatus({ phase: "verifying" });
    setStatus({ phase: "loading", progress: 0 });

    const params = {
      model,
      n_ctx: MODEL_N_CTX,
      n_batch: 512,
      use_mmap: true,
      use_mlock: false,
    };

    let loaded: LlamaContext;
    try {
      loaded = await initLlama({ ...params, n_gpu_layers: 99 }, (progress) => {
        setStatus({ phase: "loading", progress: normalizeProgress(progress) });
      });
    } catch (error) {
      console.log(`[${LOG}] GPU load failed, retrying on CPU`, error);
      loaded = await initLlama({ ...params, n_gpu_layers: 0 }, (progress) => {
        setStatus({ phase: "loading", progress: normalizeProgress(progress) });
      });
    }

    context = loaded;
    console.log(
      `[${LOG}] model ready gpu=${loaded.gpu} reasonNoGPU=${loaded.reasonNoGPU}`
    );
    setStatus({
      phase: "ready",
      gpu: loaded.gpu,
      reasonNoGPU: loaded.reasonNoGPU,
    });
    return loaded;
  })();

  try {
    return await readyPromise;
  } catch (error) {
    readyPromise = null;
    const message = error instanceof Error ? error.message : "Could not load the translation model.";
    setStatus({ phase: "error", message });
    throw error;
  }
}

export function ensureReady(): Promise<LlamaContext> {
  return loadContext();
}

async function translateUnlocked(text: string, from: string, to: string): Promise<string> {
  if (!isSupportedLang(from) || !isSupportedLang(to)) {
    throw new Error("Unsupported language.");
  }
  const trimmed = text.trim();
  if (!trimmed) {
    return "";
  }
  if (from === to) {
    return trimmed;
  }

  const ctx = await loadContext();
  const prompt = translationPrompt(trimmed, languageName(to));
  console.log(`[${LOG}] offline inference start ${from}->${to}`);
  const started = Date.now();
  const sampling = {
    n_predict: SAMPLE_N_PREDICT,
    temperature: SAMPLE_TEMPERATURE,
    top_p: SAMPLE_TOP_P,
    top_k: SAMPLE_TOP_K,
    penalty_repeat: SAMPLE_PENALTY_REPEAT,
    enable_thinking: false,
  };
  let result;
  try {
    result = await ctx.completion({
      messages: [{ role: "user", content: prompt }],
      jinja: true,
      add_generation_prompt: true,
      ...sampling,
    });
  } catch (error) {
    console.log(`[${LOG}] chat template failed, using raw prompt`, error);
    result = await ctx.completion({
      prompt,
      ...sampling,
    });
  }
  const output = (result.content || result.text || "").trim();
  console.log(
    `[${LOG}] offline inference end ${from}->${to} ms=${Date.now() - started}`
  );
  if (!output) {
    throw new Error("The model returned an empty translation.");
  }
  return output;
}

export function translate(text: string, from: string, to: string): Promise<string> {
  const run = queue.then(() => translateUnlocked(text, from, to));
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}
