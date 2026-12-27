import { describe, expect, it, vi } from "vitest";
import {
  chunkTextForTts,
  expectedContainerForMime,
  normalizeAudioMime,
  sanitizeTtsText,
  SingleFlightLruCache,
  sniffAudioContainer,
} from "./voice-utils";

describe("voice-utils", () => {
  it("normalizes MIME types with codec parameters", () => {
    expect(normalizeAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMime(" AUDIO/MP4; codecs=mp4a.40.2 ")).toBe("audio/mp4");
    expect(expectedContainerForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(expectedContainerForMime("audio/x-m4a")).toBe("mp4");
    expect(expectedContainerForMime("application/pdf")).toBeNull();
  });

  it("sniffs audio container magic bytes and rejects spoofed headers", () => {
    expect(sniffAudioContainer(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01]))).toBe("webm");
    expect(
      sniffAudioContainer(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
        ])
      )
    ).toBe("wav");
    expect(sniffAudioContainer(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00]))).toBe("ogg");
    expect(
      sniffAudioContainer(new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]))
    ).toBe("mp4");
    expect(sniffAudioContainer(new Uint8Array([0x49, 0x44, 0x33, 0x03]))).toBe("mp3");
    expect(sniffAudioContainer(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))).toBe("mp3");
    // Spoofed PNG bytes
    expect(sniffAudioContainer(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBeNull();
  });

  it("sanitizes markdown and emojis while preserving Devanagari UTF-8 intact", () => {
    const raw =
      "**पात्रता तपासणी** ✅ [अधिकृत पोर्टल](https://swavlambancard.gov.in) — तुमचे उत्पन्न `₹50,000` पेक्षा कमी आहे।";
    expect(sanitizeTtsText(raw)).toBe(
      "पात्रता तपासणी अधिकृत पोर्टल — तुमचे उत्पन्न ₹50,000 पेक्षा कमी आहे।"
    );
  });

  it("chunks English and Devanagari sentences along boundary markers", () => {
    const mr =
      "तुम्ही संजय गांधी निराधार योजनेसाठी पात्र आहात। या योजनेत दरमहा ₹1,500 मिळतात। कृपया UDID कार्ड तयार ठेवा।";
    const chunks = chunkTextForTts(mr, 65);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(65);
    }
    expect(chunks.join(" ")).toBe(mr);
  });

  it("evicts LRU entries in O(1) order and expires TTL entries", () => {
    const cache = new SingleFlightLruCache<string>({ maxEntries: 2, ttlMs: 10_000 });
    cache.set("a", "1", 0);
    cache.set("b", "2", 0);
    expect(cache.get("a", 100)).toBe("1"); // refreshes "a", so "b" is oldest
    cache.set("c", "3", 200);
    expect(cache.get("b", 200)).toBeUndefined();
    expect(cache.get("a", 200)).toBe("1");
    expect(cache.get("c", 200)).toBe("3");
    // TTL expiration
    expect(cache.get("a", 10_200)).toBeUndefined();
  });

  it("coalesces concurrent single-flight requests and clears failed inflight loads", async () => {
    const cache = new SingleFlightLruCache<string>({ maxEntries: 5, ttlMs: 10_000 });
    let calls = 0;
    let release!: (v: string) => void;
    const loader = vi.fn(() => {
      calls += 1;
      return new Promise<string>((resolve) => {
        release = resolve;
      });
    });

    const p1 = cache.getOrLoad("k1", loader);
    const p2 = cache.getOrLoad("k1", loader);
    expect(cache.inflightCount).toBe(1);
    release("audio-base64");

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(calls).toBe(1);
    expect(r1).toEqual({ value: "audio-base64", cached: false });
    expect(r2).toEqual({ value: "audio-base64", cached: true });
    expect(cache.inflightCount).toBe(0);

    // Failed load must not poison cache or inflight map
    await expect(
      cache.getOrLoad("k2", async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(cache.get("k2")).toBeUndefined();
    expect(cache.inflightCount).toBe(0);
  });
});
