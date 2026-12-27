export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_STT_DURATION_SECONDS = 30; // Sarvam REST STT limit
export const MAX_TTS_CHARS = 500;

export type DetectedAudioContainer =
  | "webm"
  | "wav"
  | "mp3"
  | "mp4"
  | "ogg";

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mp3",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/ogg",
]);

const MIME_TO_CONTAINER: Record<string, DetectedAudioContainer> = {
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/mp3": "mp3",
  "audio/mpeg": "mp3",
  "audio/mp4": "mp4",
  "audio/x-m4a": "mp4",
  "audio/m4a": "mp4",
  "audio/ogg": "ogg",
};

const CONTAINER_DEFAULT_EXT: Record<DetectedAudioContainer, string> = {
  webm: "webm",
  wav: "wav",
  mp3: "mp3",
  mp4: "m4a",
  ogg: "ogg",
};

/**
 * Strips MIME parameters such as `;codecs=opus` and lowercases the result.
 */
export function normalizeAudioMime(rawMime: string | null | undefined): string {
  if (!rawMime) return "";
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Returns the canonical audio container mapped from a normalized MIME type.
 */
export function expectedContainerForMime(
  mime: string
): DetectedAudioContainer | null {
  return MIME_TO_CONTAINER[normalizeAudioMime(mime)] ?? null;
}

export function extensionForContainer(
  container: DetectedAudioContainer
): string {
  return CONTAINER_DEFAULT_EXT[container];
}

/**
 * Inspects binary magic bytes to verify the actual audio container format and
 * defend against spoofed `Content-Type` headers.
 */
export function sniffAudioContainer(
  bytes: Uint8Array
): DetectedAudioContainer | null {
  if (bytes.length < 4) return null;

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "webm";
  }

  // WAV: "RIFF" <4 bytes> "WAVE"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  ) {
    return "wav";
  }

  // OGG: "OggS"
  if (
    bytes[0] === 0x4f && // O
    bytes[1] === 0x67 && // g
    bytes[2] === 0x67 && // g
    bytes[3] === 0x53 // S
  ) {
    return "ogg";
  }

  // MP4 / M4A: <4 bytes size> "ftyp"
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 // p
  ) {
    return "mp4";
  }

  // MP3 with ID3v2 tag: "ID3"
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return "mp3";
  }

  // Raw MPEG-1/2 Layer III frame sync: 11 set bits (0xFF followed by 0xE0..0xFF)
  // Require non-zero layer bits (Layer III = 01, Layer II = 10, Layer I = 11)
  if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0) {
    return "mp3";
  }

  return null;
}

/**
 * Strips markdown formatting and emoji pictographs while strictly preserving
 * UTF-8 Devanagari characters, vowel signs, danda punctuation, and numbers.
 */
export function sanitizeTtsText(input: string): string {
  return input
    // Replace markdown links [label](url) with just label
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, "$1")
    // Strip fenced/inline code markers
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    // Strip headings, blockquotes, list markers
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+])\s+/gm, "")
    // Strip bold/italic/strikethrough delimiters
    .replace(/(\*\*|__|~~|\*|_)/g, "")
    // Strip standalone URLs
    .replace(/https?:\/\/\S+/g, "")
    // Strip emoji / pictographs while keeping Devanagari (\u0900-\u097F) intact
    .replace(/\p{Extended_Pictographic}/gu, "")
    // Normalize whitespace
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits long English, Hindi, or Marathi text into TTS-safe chunks <= maxChars
 * along sentence boundaries (`.`, `!`, `?`, Devanagari danda `।` and double
 * danda `॥`), falling back to whitespace boundaries when a single sentence
 * exceeds `maxChars`.
 */
export function chunkTextForTts(
  rawText: string,
  maxChars: number = MAX_TTS_CHARS
): string[] {
  const cleaned = sanitizeTtsText(rawText);
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned
    .split(/(?<=[.!?।॥])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushOversized = (segment: string) => {
    const words = segment.split(/\s+/).filter(Boolean);
    let buf = "";
    for (const word of words) {
      if (word.length > maxChars) {
        if (buf) {
          chunks.push(buf);
          buf = "";
        }
        // Hard-slice unbreakable tokens along Unicode code points
        const chars = Array.from(word);
        for (let i = 0; i < chars.length; i += maxChars) {
          chunks.push(chars.slice(i, i + maxChars).join(""));
        }
        continue;
      }
      const candidate = buf ? `${buf} ${word}` : word;
      if (candidate.length <= maxChars) {
        buf = candidate;
      } else {
        if (buf) chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushOversized(sentence);
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded O(1) LRU + TTL cache with single-flight in-flight promise
 * coalescing so concurrent callers requesting the same TTS phrase trigger
 * only one upstream provider request.
 */
export class SingleFlightLruCache<V> {
  private readonly entries = new Map<string, CacheEntry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? 50);
    this.ttlMs = Math.max(1_000, options?.ttlMs ?? 30 * 60 * 1000);
  }

  get size(): number {
    return this.entries.size;
  }

  get inflightCount(): number {
    return this.inflight.size;
  }

  get(key: string, nowMs: number = Date.now()): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= nowMs) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh recency in JS Map insertion order (O(1))
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, nowMs: number = Date.now()): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, { value, expiresAt: nowMs + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  async getOrLoad(
    key: string,
    loader: () => Promise<V>,
    nowMs: number = Date.now()
  ): Promise<{ value: V; cached: boolean }> {
    const hit = this.get(key, nowMs);
    if (hit !== undefined) {
      return { value: hit, cached: true };
    }

    const existingPromise = this.inflight.get(key);
    if (existingPromise) {
      const value = await existingPromise;
      return { value, cached: true };
    }

    const promise = loader()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    const value = await promise;
    return { value, cached: false };
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }
}
