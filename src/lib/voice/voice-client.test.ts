import { describe, expect, it, vi } from "vitest";
import {
  clampMaxSeconds,
  computeRmsLevel,
  mapMediaError,
  negotiateAudioMimeType,
  smoothLevelEma,
  transitionRecorderState,
} from "./recorder-core";
import { SpeechQueueController } from "./speech-queue";

describe("recorder-core FSM and DSP helpers", () => {
  it("enforces valid recording lifecycle transitions and ignores invalid ones", () => {
    expect(transitionRecorderState("idle", "REQUEST_START")).toBe("requesting");
    expect(transitionRecorderState("idle", "STOP_REQUESTED")).toBe("idle");
    expect(transitionRecorderState("requesting", "MIC_GRANTED")).toBe("recording");
    expect(transitionRecorderState("recording", "STOP_REQUESTED")).toBe("processing");
    expect(transitionRecorderState("processing", "TRANSCRIPT_DONE")).toBe("idle");
    expect(transitionRecorderState("recording", "CANCEL")).toBe("idle");
    expect(transitionRecorderState("error", "REQUEST_START")).toBe("requesting");
  });

  it("negotiates MIME types with Safari mp4 fallback", () => {
    expect(
      negotiateAudioMimeType((m) => m === "audio/webm;codecs=opus")
    ).toBe("audio/webm;codecs=opus");
    expect(negotiateAudioMimeType((m) => m === "audio/mp4")).toBe("audio/mp4");
    expect(negotiateAudioMimeType(() => false)).toBe("");
  });

  it("computes normalized RMS level and asymmetric EMA smoothing", () => {
    const silence = new Uint8Array(64).fill(128);
    expect(computeRmsLevel(silence)).toBe(0);

    const loud = new Uint8Array(64).map((_, i) => (i % 2 === 0 ? 228 : 28));
    expect(computeRmsLevel(loud)).toBe(1);

    const rising = smoothLevelEma(0.1, 0.9);
    const falling = smoothLevelEma(0.9, 0.1);
    expect(rising - 0.1).toBeGreaterThan(0.9 - falling);
  });

  it("maps browser media errors and clamps max duration to Sarvam 30s limit", () => {
    expect(mapMediaError({ name: "NotAllowedError" })).toContain("blocked");
    expect(mapMediaError({ name: "NotFoundError" })).toContain("No microphone");
    expect(clampMaxSeconds(60)).toBe(30);
    expect(clampMaxSeconds(2)).toBe(5);
    expect(clampMaxSeconds(undefined)).toBe(30);
  });
});

describe("SpeechQueueController generation-token cancellation", () => {
  it("plays sentence chunks sequentially and resets speaking state", async () => {
    const events: string[] = [];
    const speakingStates: boolean[] = [];

    const controller = new SpeechQueueController(
      async (chunk) => {
        events.push(`fetch:${chunk}`);
        return { audioBase64: chunk, mimeType: "audio/wav" };
      },
      async (audio) => {
        events.push(`play:${audio.audioBase64}`);
      },
      { onSpeakingChange: (s) => speakingStates.push(s) }
    );

    const done = await controller.runChunks(["c1", "c2"], "mr-IN");
    expect(done).toBe(true);
    expect(events).toEqual(["fetch:c1", "play:c1", "fetch:c2", "play:c2"]);
    expect(speakingStates).toEqual([true, false]);
  });

  it("cancels stale in-flight fetches so overlapping audio never plays", async () => {
    const played: string[] = [];
    let releaseFirst!: () => void;

    const controller = new SpeechQueueController(
      async (chunk, _lang, signal) => {
        if (chunk === "old") {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
            signal.addEventListener("abort", () => resolve(), { once: true });
          });
        }
        return { audioBase64: chunk, mimeType: "audio/wav" };
      },
      async (audio) => {
        played.push(audio.audioBase64);
      }
    );

    const firstRun = controller.runChunks(["old", "old-2"], "en-IN");
    const secondRun = controller.runChunks(["new"], "en-IN");
    releaseFirst();

    const [r1, r2] = await Promise.all([firstRun, secondRun]);
    expect(r1).toBe(false);
    expect(r2).toBe(true);
    expect(played).toEqual(["new"]);
  });

  it("reports non-abort errors gracefully without leaving isSpeaking stuck", async () => {
    const onError = vi.fn();
    const controller = new SpeechQueueController(
      async () => {
        throw new Error("network down");
      },
      async () => {},
      { onError }
    );

    const done = await controller.runChunks(["hi"], "hi-IN");
    expect(done).toBe(false);
    expect(controller.isSpeaking).toBe(false);
    expect(onError).toHaveBeenLastCalledWith("Couldn't play audio.");
  });
});
