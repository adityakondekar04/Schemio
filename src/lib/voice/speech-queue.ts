/**
 * Sequential async TTS playback queue using monotonic generation tokens and
 * per-run AbortControllers so rapid `speak()` or `stop()` calls never overlap
 * audio or allow stale network responses to play out of order.
 */
export interface SpeechQueueCallbacks {
  onSpeakingChange?: (speaking: boolean) => void;
  onError?: (message: string | null) => void;
}

export interface SpeechChunkResult {
  audioBase64: string;
  mimeType: string;
}

export type FetchChunkFn = (
  chunk: string,
  language: string,
  signal: AbortSignal
) => Promise<SpeechChunkResult>;

export type PlayChunkFn = (
  audio: SpeechChunkResult,
  signal: AbortSignal
) => Promise<void>;

export class SpeechQueueController {
  private generation = 0;
  private activeAbort: AbortController | null = null;
  private speaking = false;

  constructor(
    private readonly fetchChunk: FetchChunkFn,
    private readonly playChunk: PlayChunkFn,
    private readonly callbacks: SpeechQueueCallbacks = {}
  ) {}

  get isSpeaking(): boolean {
    return this.speaking;
  }

  get currentGeneration(): number {
    return this.generation;
  }

  stop(): void {
    this.generation += 1;
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    this.setSpeaking(false);
  }

  async runChunks(chunks: string[], language: string): Promise<boolean> {
    this.stop();
    if (chunks.length === 0) {
      this.callbacks.onError?.(null);
      return true;
    }

    const myGen = this.generation;
    const controller = new AbortController();
    this.activeAbort = controller;
    this.callbacks.onError?.(null);
    this.setSpeaking(true);

    try {
      for (const chunk of chunks) {
        if (this.generation !== myGen || controller.signal.aborted) {
          return false;
        }
        const audio = await this.fetchChunk(chunk, language, controller.signal);
        if (this.generation !== myGen || controller.signal.aborted) {
          return false;
        }
        await this.playChunk(audio, controller.signal);
      }
      if (this.generation === myGen) {
        this.setSpeaking(false);
        this.activeAbort = null;
      }
      return true;
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name?: string }).name === "AbortError");
      if (this.generation === myGen) {
        this.setSpeaking(false);
        this.activeAbort = null;
        if (!isAbort) {
          this.callbacks.onError?.("Couldn't play audio.");
        }
      }
      return false;
    }
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking !== next) {
      this.speaking = next;
      this.callbacks.onSpeakingChange?.(next);
    }
  }
}
