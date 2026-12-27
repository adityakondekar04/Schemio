import { MAX_STT_DURATION_SECONDS } from "@/lib/ai/voice-utils";

export type RecorderState =
  | "idle"
  | "requesting"
  | "recording"
  | "processing"
  | "error";

export type RecorderEvent =
  | "REQUEST_START"
  | "MIC_GRANTED"
  | "STOP_REQUESTED"
  | "TRANSCRIPT_DONE"
  | "CANCEL"
  | "ERROR"
  | "RESET";

const TRANSITIONS: Record<RecorderState, Partial<Record<RecorderEvent, RecorderState>>> = {
  idle: {
    REQUEST_START: "requesting",
  },
  requesting: {
    MIC_GRANTED: "recording",
    CANCEL: "idle",
    ERROR: "error",
  },
  recording: {
    STOP_REQUESTED: "processing",
    CANCEL: "idle",
    ERROR: "error",
  },
  processing: {
    TRANSCRIPT_DONE: "idle",
    CANCEL: "idle",
    ERROR: "error",
  },
  error: {
    REQUEST_START: "requesting",
    RESET: "idle",
    CANCEL: "idle",
  },
};

/**
 * Pure finite-state transition function for voice recording lifecycle.
 * Invalid transitions safely retain the current state without side effects.
 */
export function transitionRecorderState(
  current: RecorderState,
  event: RecorderEvent
): RecorderState {
  return TRANSITIONS[current][event] ?? current;
}

export const PREFERRED_RECORDER_MIMES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

/**
 * Picks the highest-priority MediaRecorder MIME type supported by the browser.
 * Handles Safari's lack of `audio/webm` by negotiating `audio/mp4`.
 */
export function negotiateAudioMimeType(
  isTypeSupported: (mime: string) => boolean
): string {
  for (const mime of PREFERRED_RECORDER_MIMES) {
    try {
      if (isTypeSupported(mime)) return mime;
    } catch {
      // Ignore browser quirks throwing on unknown codec strings
    }
  }
  return "";
}

/**
 * Computes normalized RMS energy (0..1) from a Web Audio time-domain sample
 * buffer (`Uint8Array` centered at 128).
 */
export function computeRmsLevel(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const centered = (samples[i]! - 128) / 128;
    sumSquares += centered * centered;
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  // Amplify gentle conversational speech into a responsive 0..1 UI meter range
  return Math.min(1, Math.max(0, rms * 3.2));
}

/**
 * Exponential moving average (EMA) smoother with asymmetric attack/release
 * so level bars snap up quickly on speech and settle smoothly in silence.
 */
export function smoothLevelEma(
  previous: number,
  target: number,
  attackAlpha = 0.45,
  releaseAlpha = 0.18
): number {
  const clampedPrev = Math.min(1, Math.max(0, previous));
  const clampedTarget = Math.min(1, Math.max(0, target));
  const alpha = clampedTarget >= clampedPrev ? attackAlpha : releaseAlpha;
  return clampedPrev + (clampedTarget - clampedPrev) * alpha;
}

/**
 * Maps browser MediaDevices / permission errors to actionable, plain-language copy.
 */
export function mapMediaError(error: unknown): string {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Microphone blocked — allow it in your browser settings.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone found on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Microphone is busy in another app.";
  }
  if (name === "AbortError") {
    return "Recording was cancelled.";
  }
  return "Could not access the microphone. Please try again.";
}

export function clampMaxSeconds(requested?: number): number {
  if (!requested || !Number.isFinite(requested) || requested <= 0) {
    return MAX_STT_DURATION_SECONDS;
  }
  return Math.min(MAX_STT_DURATION_SECONDS, Math.max(5, Math.floor(requested)));
}
