import { createHash } from "node:crypto";
import { z } from "zod";
import {
  extensionForContainer,
  sanitizeTtsText,
  SingleFlightLruCache,
  type DetectedAudioContainer,
} from "./voice-utils";

const SARVAM_BASE_URL = "https://api.sarvam.ai";
const DEFAULT_STT_MODEL = "saaras:v4";
const DEFAULT_TTS_MODEL = "bulbul:v4-flash";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TTS_RETRIES = 1;

export type SarvamLanguageCode = "en-IN" | "hi-IN" | "mr-IN";
export type SarvamSttLanguage = SarvamLanguageCode | "unknown";

export type SarvamErrorCode = "VOICE_DISABLED" | "VOICE_UPSTREAM";

export class SarvamError extends Error {
  constructor(
    public readonly code: SarvamErrorCode,
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "SarvamError";
  }
}

const DEFAULT_SPEAKERS_V4: Record<SarvamLanguageCode, string> = {
  "en-IN": "simran_en_customer",
  "hi-IN": "kavya_hi_conversational",
  "mr-IN": "kavya_hi_conversational",
};

const SttResponseSchema = z.object({
  request_id: z.string().nullable().optional(),
  transcript: z.string().default(""),
  language_code: z.string().nullable().optional(),
  language_probability: z.number().nullable().optional(),
});

const TtsResponseSchema = z.object({
  request_id: z.string().nullable().optional(),
  audios: z.array(z.string().min(1)).min(1),
});

export interface SpeechToTextResult {
  transcript: string;
  detectedLanguage: string | null;
  durationMs: number;
}

export interface TextToSpeechResult {
  audioBase64: string;
  mimeType: string;
  cached: boolean;
}

const sharedTtsCache = new SingleFlightLruCache<{
  audioBase64: string;
  mimeType: string;
}>({
  maxEntries: 50,
  ttlMs: 30 * 60 * 1000,
});

export function isSarvamConfigured(): boolean {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

function getApiKey(): string {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) {
    throw new SarvamError(
      "VOICE_DISABLED",
      "Voice service is not configured on this server.",
      503
    );
  }
  return key;
}

/**
 * Normalizes short UI language codes (`en`, `hi`, `mr`) to Sarvam BCP-47
 * codes (`en-IN`, `hi-IN`, `mr-IN`).
 */
export function normalizeTtsLanguage(
  raw: string | null | undefined
): SarvamLanguageCode {
  const v = raw?.trim().toLowerCase();
  if (v === "hi" || v === "hi-in") return "hi-IN";
  if (v === "mr" || v === "mr-in") return "mr-IN";
  return "en-IN";
}

export function normalizeSttLanguage(
  raw: string | null | undefined
): SarvamSttLanguage {
  const v = raw?.trim().toLowerCase();
  if (v === "en" || v === "en-in") return "en-IN";
  if (v === "hi" || v === "hi-in") return "hi-IN";
  if (v === "mr" || v === "mr-in") return "mr-IN";
  return "unknown";
}

function buildTtsCacheKey(
  language: SarvamLanguageCode,
  model: string,
  speaker: string,
  text: string
): string {
  // Store fixed-length SHA-256 digest instead of raw prompt text in LRU Map keys
  return createHash("sha256")
    .update(`${model}\0${speaker}\0${language}\0${text}`, "utf8")
    .digest("hex");
}

function createAbortControllerWithTimeout(timeoutMs: number): {
  controller: AbortController;
  clear: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    controller,
    clear: () => clearTimeout(timer),
  };
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function clearTtsCacheForTests(): void {
  sharedTtsCache.clear();
}

/**
 * Transcribes an audio Blob using Sarvam AI REST STT (`saaras:v4` by default).
 * Never logs or forwards audio bytes or provider error bodies.
 */
export async function speechToText(params: {
  audio: Blob;
  container: DetectedAudioContainer;
  languageCode?: SarvamSttLanguage;
  mode?: "transcribe" | "codemix" | "translate" | "verbatim" | "translit";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  apiKeyOverride?: string;
}): Promise<SpeechToTextResult> {
  const apiKey = params.apiKeyOverride ?? getApiKey();
  const model = process.env.SARVAM_STT_MODEL?.trim() || DEFAULT_STT_MODEL;
  const languageCode = params.languageCode ?? "unknown";
  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ext = extensionForContainer(params.container);

  const form = new FormData();
  form.append("file", params.audio, `recording.${ext}`);
  form.append("model", model);
  form.append("language_code", languageCode);
  form.append("mode", params.mode ?? "transcribe");

  const startedAt = Date.now();
  const { controller, clear } = createAbortControllerWithTimeout(timeoutMs);
  let res: Response;
  try {
    res = await fetchFn(`${SARVAM_BASE_URL}/speech-to-text`, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: form,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch {
    throw new SarvamError(
      "VOICE_UPSTREAM",
      "Speech transcription service is temporarily unavailable.",
      502
    );
  } finally {
    clear();
  }

  if (!res.ok) {
    throw new SarvamError(
      "VOICE_UPSTREAM",
      "Speech transcription failed upstream.",
      502
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await res.json();
  } catch {
    throw new SarvamError(
      "VOICE_UPSTREAM",
      "Speech transcription returned an invalid response.",
      502
    );
  }

  const parsed = SttResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new SarvamError(
      "VOICE_UPSTREAM",
      "Speech transcription response failed validation.",
      502
    );
  }

  return {
    transcript: parsed.data.transcript.trim(),
    detectedLanguage: parsed.data.language_code ?? null,
    durationMs: Math.max(0, Date.now() - startedAt),
  };
}

/**
 * Synthesizes natural Indian speech via Sarvam AI REST TTS (`bulbul:v4-flash`
 * by default) using `language_code` and a bounded single-flight LRU cache.
 */
export async function textToSpeech(params: {
  text: string;
  language: SarvamLanguageCode;
  speaker?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  apiKeyOverride?: string;
  cache?: SingleFlightLruCache<{ audioBase64: string; mimeType: string }>;
}): Promise<TextToSpeechResult> {
  const apiKey = params.apiKeyOverride ?? getApiKey();
  const cleanText = sanitizeTtsText(params.text);
  if (!cleanText) {
    throw new SarvamError(
      "VOICE_UPSTREAM",
      "Text to synthesize cannot be empty.",
      400
    );
  }

  const model = process.env.SARVAM_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;
  const speaker =
    params.speaker?.trim() ||
    process.env.SARVAM_TTS_SPEAKER?.trim() ||
    DEFAULT_SPEAKERS_V4[params.language];
  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cache = params.cache ?? sharedTtsCache;
  const cacheKey = buildTtsCacheKey(params.language, model, speaker, cleanText);

  const { value, cached } = await cache.getOrLoad(cacheKey, async () => {
    let lastError: SarvamError | null = null;

    for (let attempt = 0; attempt <= MAX_TTS_RETRIES; attempt++) {
      const { controller, clear } = createAbortControllerWithTimeout(timeoutMs);
      let res: Response;
      try {
        res = await fetchFn(`${SARVAM_BASE_URL}/text-to-speech`, {
          method: "POST",
          headers: {
            "api-subscription-key": apiKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            text: cleanText,
            language_code: params.language,
            model,
            speaker,
          }),
          signal: controller.signal,
          cache: "no-store",
        });
      } catch {
        clear();
        lastError = new SarvamError(
          "VOICE_UPSTREAM",
          "Speech synthesis service is temporarily unavailable.",
          502
        );
        if (attempt < MAX_TTS_RETRIES) {
          await sleep(150 + Math.floor(Math.random() * 150));
          continue;
        }
        throw lastError;
      }
      clear();

      if (!res.ok) {
        lastError = new SarvamError(
          "VOICE_UPSTREAM",
          "Speech synthesis failed upstream.",
          502
        );
        if (isTransientStatus(res.status) && attempt < MAX_TTS_RETRIES) {
          await sleep(150 + Math.floor(Math.random() * 150));
          continue;
        }
        throw lastError;
      }

      let rawJson: unknown;
      try {
        rawJson = await res.json();
      } catch {
        throw new SarvamError(
          "VOICE_UPSTREAM",
          "Speech synthesis returned an invalid response.",
          502
        );
      }

      const parsed = TtsResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        throw new SarvamError(
          "VOICE_UPSTREAM",
          "Speech synthesis response failed validation.",
          502
        );
      }

      return {
        audioBase64: parsed.data.audios[0]!,
        mimeType: "audio/wav",
      };
    }

    throw (
      lastError ??
      new SarvamError("VOICE_UPSTREAM", "Speech synthesis failed upstream.", 502)
    );
  });

  return {
    audioBase64: value.audioBase64,
    mimeType: value.mimeType,
    cached,
  };
}
