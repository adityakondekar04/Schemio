import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearTtsCacheForTests,
  normalizeSttLanguage,
  normalizeTtsLanguage,
  SarvamError,
  speechToText,
  textToSpeech,
} from "./sarvam";
import { SingleFlightLruCache } from "./voice-utils";

describe("Sarvam AI client", () => {
  beforeEach(() => {
    clearTtsCacheForTests();
    delete process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_STT_MODEL;
    delete process.env.SARVAM_TTS_MODEL;
    delete process.env.SARVAM_TTS_SPEAKER;
  });

  it("normalizes short and BCP-47 language codes", () => {
    expect(normalizeTtsLanguage("mr")).toBe("mr-IN");
    expect(normalizeTtsLanguage("hi-in")).toBe("hi-IN");
    expect(normalizeTtsLanguage("en")).toBe("en-IN");
    expect(normalizeSttLanguage("hi")).toBe("hi-IN");
    expect(normalizeSttLanguage("auto")).toBe("unknown");
  });

  it("throws VOICE_DISABLED when SARVAM_API_KEY is missing", async () => {
    await expect(
      speechToText({
        audio: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], {
          type: "audio/webm",
        }),
        container: "webm",
      })
    ).rejects.toMatchObject({ code: "VOICE_DISABLED", status: 503 });

    await expect(
      textToSpeech({ text: "Hello", language: "en-IN" })
    ).rejects.toMatchObject({ code: "VOICE_DISABLED", status: 503 });
  });

  it("calls Sarvam STT with saaras:v4 and returns transcript + detectedLanguage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: "req_1",
          transcript: "माझे वय ६२ वर्षे आहे",
          language_code: "mr-IN",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await speechToText({
      audio: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], {
        type: "audio/webm",
      }),
      container: "webm",
      languageCode: "mr-IN",
      fetchImpl: fetchMock,
      apiKeyOverride: "test-key",
    });

    expect(res.transcript).toBe("माझे वय ६२ वर्षे आहे");
    expect(res.detectedLanguage).toBe("mr-IN");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    const sentForm = init.body as FormData;
    expect(sentForm.get("model")).toBe("saaras:v4");
    expect(sentForm.get("language_code")).toBe("mr-IN");
    expect(sentForm.get("mode")).toBe("transcribe");
    expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe(
      "test-key"
    );
  });

  it("never leaks upstream error bodies on STT failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("internal secret stack trace", { status: 500 })
    );

    try {
      await speechToText({
        audio: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])]),
        container: "webm",
        fetchImpl: fetchMock,
        apiKeyOverride: "test-key",
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(SarvamError);
      expect((err as SarvamError).code).toBe("VOICE_UPSTREAM");
      expect((err as SarvamError).status).toBe(502);
      expect((err as SarvamError).message).not.toContain("secret stack trace");
    }
  });

  it("calls Sarvam TTS with bulbul:v4-flash, language_code, retries 503, and caches via single-flight LRU", async () => {
    const cache = new SingleFlightLruCache<{ audioBase64: string; mimeType: string }>({
      maxEntries: 10,
      ttlMs: 60_000,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ audios: ["UklGRg=="] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    const first = await textToSpeech({
      text: "नमस्ते **दुनिया** ✅",
      language: "hi-IN",
      fetchImpl: fetchMock,
      apiKeyOverride: "test-key",
      cache,
    });

    expect(first).toEqual({
      audioBase64: "UklGRg==",
      mimeType: "audio/wav",
      cached: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const sentBody = JSON.parse(fetchMock.mock.calls[1]![1].body as string);
    expect(sentBody.model).toBe("bulbul:v4-flash");
    expect(sentBody.language_code).toBe("hi-IN");
    expect(sentBody.text).toBe("नमस्ते दुनिया");

    // Second identical request hits cache with zero extra upstream call
    const second = await textToSpeech({
      text: "नमस्ते दुनिया",
      language: "hi-IN",
      fetchImpl: fetchMock,
      apiKeyOverride: "test-key",
      cache,
    });
    expect(second.cached).toBe(true);
    expect(second.audioBase64).toBe("UklGRg==");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
