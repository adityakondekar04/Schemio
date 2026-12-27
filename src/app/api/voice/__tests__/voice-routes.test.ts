import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_AUDIO_BYTES, MAX_TTS_CHARS } from "@/lib/ai/voice-utils";

const WEBM_HEADER = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]);
const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

vi.mock("@/lib/ai/sarvam", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/sarvam")>();
  return {
    ...actual,
    speechToText: vi.fn().mockResolvedValue({
      transcript: "Hello world",
      detectedLanguage: "en-IN",
      durationMs: 120,
    }),
    textToSpeech: vi.fn().mockResolvedValue({
      audioBase64: "UklGRg==",
      mimeType: "audio/wav",
      cached: false,
    }),
  };
});

describe("Voice API routes", () => {
  beforeEach(() => {
    delete process.env.SARVAM_API_KEY;
    vi.clearAllMocks();
  });

  it("GET /api/voice/status reports disabled when SARVAM_API_KEY is unset", async () => {
    const { GET } = await import("../status/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.enabled).toBe(false);
    expect(json.data.maxDurationSeconds).toBe(30);
    expect(res.headers.get("cache-control")).toBe("no-store");

    process.env.SARVAM_API_KEY = "sk-test";
    const enabledRes = await GET();
    const enabledJson = await enabledRes.json();
    expect(enabledJson.data.enabled).toBe(true);
  });

  it("POST /api/voice/stt returns 503 VOICE_DISABLED without key", async () => {
    const { POST } = await import("../stt/route");
    const fd = new FormData();
    fd.append("audio", new Blob([WEBM_HEADER], { type: "audio/webm" }), "a.webm");
    const res = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: fd,
        headers: { "x-forwarded-for": "10.1.0.1" },
      })
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("VOICE_DISABLED");
  });

  it("POST /api/voice/stt rejects empty, oversized, wrong MIME, and spoofed magic bytes", async () => {
    process.env.SARVAM_API_KEY = "sk-test";
    const { POST } = await import("../stt/route");

    // Empty file -> 400
    const emptyFd = new FormData();
    emptyFd.append("audio", new Blob([], { type: "audio/webm" }), "empty.webm");
    const emptyRes = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: emptyFd,
        headers: { "x-forwarded-for": "10.1.0.2" },
      })
    );
    expect(emptyRes.status).toBe(400);

    // Oversized file (10 MB + 1 byte) -> 413
    const bigBytes = new Uint8Array(MAX_AUDIO_BYTES + 1);
    const bigFd = new FormData();
    bigFd.append("audio", new Blob([bigBytes], { type: "audio/webm" }), "big.webm");
    const bigRes = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: bigFd,
        headers: { "x-forwarded-for": "10.1.0.3" },
      })
    );
    expect(bigRes.status).toBe(413);

    // Disallowed MIME -> 415
    const badMimeFd = new FormData();
    badMimeFd.append("audio", new Blob([PNG_HEADER], { type: "image/png" }), "x.png");
    const badMimeRes = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: badMimeFd,
        headers: { "x-forwarded-for": "10.1.0.4" },
      })
    );
    expect(badMimeRes.status).toBe(415);

    // Spoofed MIME (PNG bytes claiming audio/webm) -> 415
    const spoofFd = new FormData();
    spoofFd.append("audio", new Blob([PNG_HEADER], { type: "audio/webm" }), "x.webm");
    const spoofRes = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: spoofFd,
        headers: { "x-forwarded-for": "10.1.0.5" },
      })
    );
    expect(spoofRes.status).toBe(415);

    // Valid WebM -> 200
    const okFd = new FormData();
    okFd.append(
      "audio",
      new Blob([WEBM_HEADER], { type: "audio/webm;codecs=opus" }),
      "ok.webm"
    );
    okFd.append("language", "en-IN");
    const okRes = await POST(
      new Request("http://localhost:3000/api/voice/stt", {
        method: "POST",
        body: okFd,
        headers: { "x-forwarded-for": "10.1.0.6" },
      })
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).data).toEqual({
      transcript: "Hello world",
      detectedLanguage: "en-IN",
    });
  });

  it("POST /api/voice/tts validates length, disables cleanly, and returns audioBase64", async () => {
    const { POST } = await import("../tts/route");

    const disabledRes = await POST(
      new Request("http://localhost:3000/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.2.0.1" },
        body: JSON.stringify({ text: "Hi", language: "en" }),
      })
    );
    expect(disabledRes.status).toBe(503);

    process.env.SARVAM_API_KEY = "sk-test";
    const tooLongRes = await POST(
      new Request("http://localhost:3000/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.2.0.2" },
        body: JSON.stringify({ text: "a".repeat(MAX_TTS_CHARS + 10), language: "en" }),
      })
    );
    expect(tooLongRes.status).toBe(400);

    const okRes = await POST(
      new Request("http://localhost:3000/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.2.0.3" },
        body: JSON.stringify({ text: "नमस्ते", language: "hi" }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("private, max-age=0");
    expect((await okRes.json()).data.audioBase64).toBe("UklGRg==");
  });
});
