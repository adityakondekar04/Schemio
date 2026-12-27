import { z } from "zod";
import {
  isSarvamConfigured,
  normalizeTtsLanguage,
  SarvamError,
  textToSpeech,
} from "@/lib/ai/sarvam";
import { MAX_TTS_CHARS, sanitizeTtsText } from "@/lib/ai/voice-utils";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TTS_MAX_PER_MIN = 20;
const ONE_MINUTE_MS = 60_000;

const TtsRequestSchema = z.object({
  text: z.string().min(1, "Text is required.").max(MAX_TTS_CHARS * 2),
  language: z.string().max(16).optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = limit(`voice:tts:${ip}`, TTS_MAX_PER_MIN, ONE_MINUTE_MS);
  if (!rl.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many speech requests. Please wait a minute and try again.",
      429,
      { headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  if (!isSarvamConfigured()) {
    return fail(
      "VOICE_DISABLED",
      "Read-aloud is disabled until SARVAM_API_KEY is configured.",
      503
    );
  }

  const parsed = await parseBody(req, TtsRequestSchema);
  if (!parsed.ok) return parsed.response;

  const cleanedText = sanitizeTtsText(parsed.data.text);
  if (!cleanedText) {
    return fail("EMPTY_TEXT", "Text cannot be empty after formatting.", 400);
  }
  if (cleanedText.length > MAX_TTS_CHARS) {
    return fail(
      "TEXT_TOO_LONG",
      `Text exceeds the ${MAX_TTS_CHARS}-character limit.`,
      400
    );
  }

  const language = normalizeTtsLanguage(parsed.data.language);

  try {
    const result = await textToSpeech({
      text: cleanedText,
      language,
    });

    return ok(
      {
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        cached: result.cached,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=0",
        },
      }
    );
  } catch (error) {
    if (error instanceof SarvamError) {
      return fail(error.code, error.message, error.status);
    }
    return fail(
      "VOICE_UPSTREAM",
      "Could not synthesize speech right now. Please try again.",
      502
    );
  }
}
