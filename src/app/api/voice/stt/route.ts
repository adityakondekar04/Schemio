import {
  isSarvamConfigured,
  normalizeSttLanguage,
  SarvamError,
  speechToText,
} from "@/lib/ai/sarvam";
import {
  ALLOWED_AUDIO_MIME_TYPES,
  expectedContainerForMime,
  MAX_AUDIO_BYTES,
  normalizeAudioMime,
  sniffAudioContainer,
} from "@/lib/ai/voice-utils";
import { fail, getClientIp, ok } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STT_MAX_PER_MIN = 10;
const ONE_MINUTE_MS = 60_000;

function logSttMetadata(meta: {
  sizeBytes: number;
  container: string;
  durationMs: number;
  status: number;
}) {
  // Intentionally logs only non-PII operational metadata — never audio or text.
  console.info("[schemio/voice/stt]", meta);
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const ip = getClientIp(req);
  const rl = limit(`voice:stt:${ip}`, STT_MAX_PER_MIN, ONE_MINUTE_MS);
  if (!rl.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many voice requests. Please wait a minute and try again.",
      429,
      { headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  if (!isSarvamConfigured()) {
    return fail(
      "VOICE_DISABLED",
      "Voice transcription is disabled until SARVAM_API_KEY is configured.",
      503
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("INVALID_FORM", "Request must be multipart/form-data.", 400);
  }

  const audioField = form.get("audio");
  if (!(audioField instanceof Blob)) {
    return fail("MISSING_AUDIO", "Audio file field is required.", 400);
  }

  if (audioField.size === 0) {
    return fail("EMPTY_AUDIO", "Recorded audio file is empty.", 400);
  }

  if (audioField.size > MAX_AUDIO_BYTES) {
    return fail(
      "AUDIO_TOO_LARGE",
      "Audio file exceeds the 10 MB limit.",
      413
    );
  }

  const normalizedMime = normalizeAudioMime(audioField.type);
  const expectedContainer = expectedContainerForMime(normalizedMime);
  if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime) || !expectedContainer) {
    return fail(
      "UNSUPPORTED_MEDIA_TYPE",
      "Unsupported audio format. Use WebM, WAV, MP3, MP4/M4A, or OGG.",
      415
    );
  }

  const bytes = new Uint8Array(await audioField.arrayBuffer());
  if (bytes.byteLength === 0) {
    return fail("EMPTY_AUDIO", "Recorded audio file is empty.", 400);
  }
  if (bytes.byteLength > MAX_AUDIO_BYTES) {
    return fail(
      "AUDIO_TOO_LARGE",
      "Audio file exceeds the 10 MB limit.",
      413
    );
  }

  const sniffedContainer = sniffAudioContainer(bytes);
  if (!sniffedContainer || sniffedContainer !== expectedContainer) {
    return fail(
      "UNSUPPORTED_MEDIA_TYPE",
      "Audio file content does not match its declared format.",
      415
    );
  }

  const rawLang = form.get("language");
  const languageCode = normalizeSttLanguage(
    typeof rawLang === "string" ? rawLang : null
  );

  try {
    const result = await speechToText({
      audio: new Blob([bytes], { type: normalizedMime }),
      container: sniffedContainer,
      languageCode,
    });

    logSttMetadata({
      sizeBytes: bytes.byteLength,
      container: sniffedContainer,
      durationMs: result.durationMs,
      status: 200,
    });

    return ok({
      transcript: result.transcript,
      detectedLanguage: result.detectedLanguage,
    });
  } catch (error) {
    const status = error instanceof SarvamError ? error.status : 502;
    const code = error instanceof SarvamError ? error.code : "VOICE_UPSTREAM";
    logSttMetadata({
      sizeBytes: bytes.byteLength,
      container: sniffedContainer,
      durationMs: Math.max(0, Date.now() - startedAt),
      status,
    });
    return fail(
      code,
      code === "VOICE_DISABLED"
        ? "Voice transcription is disabled."
        : "Could not transcribe audio right now. Please try again.",
      status
    );
  }
}
