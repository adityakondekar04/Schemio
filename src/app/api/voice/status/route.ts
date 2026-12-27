import { isSarvamConfigured } from "@/lib/ai/sarvam";
import {
  MAX_AUDIO_BYTES,
  MAX_STT_DURATION_SECONDS,
  MAX_TTS_CHARS,
} from "@/lib/ai/voice-utils";
import { ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return ok(
    {
      enabled: isSarvamConfigured(),
      maxAudioBytes: MAX_AUDIO_BYTES,
      maxDurationSeconds: MAX_STT_DURATION_SECONDS,
      maxTtsChars: MAX_TTS_CHARS,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
