import { describe, expect, it } from "vitest";
import {
  formatCallDuration,
  INITIAL_VOICE_CALL_SNAPSHOT,
  isVoiceCallActive,
  transitionVoiceCall,
} from "./call-fsm";

describe("voice call finite-state machine", () => {
  it("starts a call into listening and flows through a full conversational turn", () => {
    let snap = transitionVoiceCall(INITIAL_VOICE_CALL_SNAPSHOT, "START_CALL");
    expect(snap.state).toBe("listening");
    expect(isVoiceCallActive(snap.state)).toBe(true);

    snap = transitionVoiceCall(snap, "SPEECH_DETECTED");
    expect(snap.state).toBe("user_speaking");

    snap = transitionVoiceCall(snap, "USER_FINISHED_SPEAKING");
    expect(snap.state).toBe("processing");

    snap = transitionVoiceCall(snap, "AI_SPEAK_START");
    expect(snap.state).toBe("ai_speaking");

    snap = transitionVoiceCall(snap, "AI_SPEAK_END");
    expect(snap.state).toBe("listening");
  });

  it("never lets AI interrupt while the user is actively speaking", () => {
    let snap = transitionVoiceCall(INITIAL_VOICE_CALL_SNAPSHOT, "START_CALL");
    snap = transitionVoiceCall(snap, "SPEECH_DETECTED");
    expect(snap.state).toBe("user_speaking");

    const blocked = transitionVoiceCall(snap, "AI_SPEAK_START");
    expect(blocked.state).toBe("user_speaking");
  });

  it("allows the user to interrupt AI speech and immediately returns to listening", () => {
    let snap = transitionVoiceCall(INITIAL_VOICE_CALL_SNAPSHOT, "START_CALL");
    snap = transitionVoiceCall(snap, "USER_FINISHED_SPEAKING");
    snap = transitionVoiceCall(snap, "AI_SPEAK_START");
    expect(snap.state).toBe("ai_speaking");

    snap = transitionVoiceCall(snap, "USER_INTERRUPT");
    expect(snap.state).toBe("listening");
    expect(snap.muted).toBe(false);
  });

  it("respects mute during AI speech and returns to muted state once AI finishes", () => {
    let snap = transitionVoiceCall(INITIAL_VOICE_CALL_SNAPSHOT, "START_CALL");
    snap = transitionVoiceCall(snap, "USER_FINISHED_SPEAKING");
    snap = transitionVoiceCall(snap, "AI_SPEAK_START");
    snap = transitionVoiceCall(snap, "MUTE");
    expect(snap.state).toBe("ai_speaking");
    expect(snap.muted).toBe(true);

    snap = transitionVoiceCall(snap, "AI_SPEAK_END");
    expect(snap.state).toBe("muted");

    snap = transitionVoiceCall(snap, "UNMUTE");
    expect(snap.state).toBe("listening");
    expect(snap.muted).toBe(false);
  });

  it("ends the call cleanly and allows restarting", () => {
    let snap = transitionVoiceCall(INITIAL_VOICE_CALL_SNAPSHOT, "START_CALL");
    snap = transitionVoiceCall(snap, "END_CALL");
    expect(snap.state).toBe("ended");
    expect(isVoiceCallActive(snap.state)).toBe(false);

    snap = transitionVoiceCall(snap, "START_CALL");
    expect(snap.state).toBe("listening");
  });

  it("formats call duration as mm:ss", () => {
    expect(formatCallDuration(0)).toBe("00:00");
    expect(formatCallDuration(65)).toBe("01:05");
    expect(formatCallDuration(-4)).toBe("00:00");
  });
});
