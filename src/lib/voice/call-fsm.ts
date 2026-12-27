/**
 * Pure finite-state machine governing a live phone-call style AI voice session.
 *
 * Key behavioural guarantees:
 * 1. The AI never automatically interrupts the user while `user_speaking`.
 * 2. The user can interrupt AI speech at any moment (`USER_INTERRUPT`).
 * 3. Muting cleanly prevents listening/speaking capture until unmuted.
 * 4. Ending a call terminates active voice loops cleanly and allows restart.
 */

export type VoiceCallState =
  | "idle"
  | "listening"
  | "user_speaking"
  | "processing"
  | "ai_speaking"
  | "muted"
  | "ended";

export type VoiceCallEvent =
  | "START_CALL"
  | "SPEECH_DETECTED"
  | "USER_FINISHED_SPEAKING"
  | "AI_PROCESSING_DONE_SILENT"
  | "AI_SPEAK_START"
  | "AI_SPEAK_END"
  | "USER_INTERRUPT"
  | "MUTE"
  | "UNMUTE"
  | "END_CALL"
  | "RESET";

export interface VoiceCallSnapshot {
  state: VoiceCallState;
  muted: boolean;
  /** Remembered state to return to if unmuted while AI isn't speaking. */
  resumeAfterAiSpeech: boolean;
}

export const INITIAL_VOICE_CALL_SNAPSHOT: VoiceCallSnapshot = {
  state: "idle",
  muted: false,
  resumeAfterAiSpeech: true,
};

export function transitionVoiceCall(
  current: VoiceCallSnapshot,
  event: VoiceCallEvent
): VoiceCallSnapshot {
  switch (event) {
    case "START_CALL": {
      if (current.state === "idle" || current.state === "ended") {
        return {
          state: "listening",
          muted: false,
          resumeAfterAiSpeech: true,
        };
      }
      return current;
    }

    case "SPEECH_DETECTED": {
      if (current.state === "listening" && !current.muted) {
        return { ...current, state: "user_speaking" };
      }
      return current;
    }

    case "USER_FINISHED_SPEAKING": {
      if (
        current.state === "user_speaking" ||
        current.state === "listening"
      ) {
        return { ...current, state: "processing" };
      }
      return current;
    }

    case "AI_PROCESSING_DONE_SILENT": {
      if (current.state === "processing") {
        return {
          ...current,
          state: current.muted ? "muted" : "listening",
        };
      }
      return current;
    }

    case "AI_SPEAK_START": {
      // Never interrupt the user if they are actively speaking or if call ended/idle.
      if (
        current.state === "user_speaking" ||
        current.state === "idle" ||
        current.state === "ended"
      ) {
        return current;
      }
      return { ...current, state: "ai_speaking" };
    }

    case "AI_SPEAK_END": {
      if (current.state === "ai_speaking") {
        return {
          ...current,
          state: current.muted ? "muted" : "listening",
        };
      }
      return current;
    }

    case "USER_INTERRUPT": {
      // User explicitly stops AI speech to speak immediately.
      if (current.state === "ai_speaking") {
        return {
          ...current,
          muted: false,
          state: "listening",
        };
      }
      return current;
    }

    case "MUTE": {
      if (current.state === "idle" || current.state === "ended") {
        return current;
      }
      if (current.state === "ai_speaking" || current.state === "processing") {
        return { ...current, muted: true };
      }
      return { ...current, muted: true, state: "muted" };
    }

    case "UNMUTE": {
      if (current.state === "idle" || current.state === "ended") {
        return current;
      }
      if (current.state === "muted") {
        return { ...current, muted: false, state: "listening" };
      }
      return { ...current, muted: false };
    }

    case "END_CALL": {
      if (current.state === "idle") {
        return current;
      }
      return {
        state: "ended",
        muted: false,
        resumeAfterAiSpeech: false,
      };
    }

    case "RESET": {
      return { ...INITIAL_VOICE_CALL_SNAPSHOT };
    }

    default:
      return current;
  }
}

export function isVoiceCallActive(state: VoiceCallState): boolean {
  return state !== "idle" && state !== "ended";
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
