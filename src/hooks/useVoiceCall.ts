"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { langToBcp47, type Lang } from "@/lib/i18n";
import {
  INITIAL_VOICE_CALL_SNAPSHOT,
  isVoiceCallActive,
  transitionVoiceCall,
  type VoiceCallEvent,
  type VoiceCallSnapshot,
  type VoiceCallState,
} from "@/lib/voice/call-fsm";
import {
  computeRmsLevel,
  mapMediaError,
  negotiateAudioMimeType,
  smoothLevelEma,
} from "@/lib/voice/recorder-core";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export type VoiceEngineBackend = "sarvam" | "web_speech" | "unavailable";

export interface UseVoiceCallOptions {
  lang: Lang;
  onUserUtterance: (transcript: string) => Promise<void> | void;
  onAnnounce?: (text: string) => void;
}

export interface UseVoiceCallResult {
  callState: VoiceCallState;
  active: boolean;
  muted: boolean;
  supported: boolean;
  backend: VoiceEngineBackend;
  level: number;
  interimTranscript: string;
  durationSeconds: number;
  error: string | null;
  startCall: () => Promise<void>;
  endCall: () => void;
  toggleMute: () => void;
  interruptAi: () => void;
  finishSpeakingNow: () => void;
  speakAiResponse: (text: string, overrideLang?: Lang) => Promise<void>;
  stopAiSpeech: () => void;
}

/**
 * Live phone-call voice hook combining:
 * - Real speech input: browser SpeechRecognition (with live interim transcript &
 *   Web Audio RMS energy meter) OR Sarvam AI `/api/voice/stt` via MediaRecorder.
 * - Real speech output: Sarvam AI `/api/voice/tts` when configured, with automatic
 *   fallback to real `window.speechSynthesis` (en-IN / hi-IN / mr-IN).
 * - Strict turn-taking via `transitionVoiceCall`: AI never interrupts user speech;
 *   user can interrupt AI speech instantaneously.
 */
export function useVoiceCall({
  lang,
  onUserUtterance,
  onAnnounce,
}: UseVoiceCallOptions): UseVoiceCallResult {
  const [snapshot, setSnapshot] = useState<VoiceCallSnapshot>(
    INITIAL_VOICE_CALL_SNAPSHOT
  );
  const [sarvamEnabled, setSarvamEnabled] = useState(false);
  const [supported, setSupported] = useState(true);
  const [backend, setBackend] = useState<VoiceEngineBackend>("web_speech");
  const [level, setLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const snapshotRef = useRef<VoiceCallSnapshot>(INITIAL_VOICE_CALL_SNAPSHOT);
  const langRef = useRef<Lang>(lang);
  const sarvamRef = useRef(false);
  const onUtteranceRef = useRef(onUserUtterance);
  const onAnnounceRef = useRef(onAnnounce);
  const mountedRef = useRef(true);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const finalBufferRef = useRef<string>("");
  const silenceTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);

  // MediaRecorder fallback (when Sarvam enabled & Web SpeechRecognition unavailable)
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<BlobPart[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const levelRef = useRef(0);

  // Playback refs (Sarvam Audio or Web SpeechSynthesis)
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const aiSpeakingWaveRef = useRef<number | null>(null);

  langRef.current = lang;
  sarvamRef.current = sarvamEnabled;
  onUtteranceRef.current = onUserUtterance;
  onAnnounceRef.current = onAnnounce;

  const dispatch = useCallback((event: VoiceCallEvent): VoiceCallSnapshot => {
    const next = transitionVoiceCall(snapshotRef.current, event);
    snapshotRef.current = next;
    if (mountedRef.current) {
      setSnapshot(next);
    }
    return next;
  }, []);

  // Probe capabilities + Sarvam voice availability once on mount
  useEffect(() => {
    mountedRef.current = true;
    const hasWebRecognition = getSpeechRecognitionCtor() !== null;
    const hasMediaRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    let cancelled = false;
    void fetch("/api/voice/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; data?: { enabled?: boolean } } | null) => {
        if (cancelled || !mountedRef.current) return;
        const enabled = Boolean(json?.ok && json.data?.enabled);
        setSarvamEnabled(enabled);
        if (enabled && hasMediaRecorder) {
          setBackend("sarvam");
          setSupported(true);
        } else if (hasWebRecognition) {
          setBackend("web_speech");
          setSupported(true);
        } else {
          setBackend("unavailable");
          setSupported(false);
        }
      })
      .catch(() => {
        if (cancelled || !mountedRef.current) return;
        if (hasWebRecognition) {
          setBackend("web_speech");
          setSupported(true);
        } else {
          setBackend("unavailable");
          setSupported(false);
        }
      });

    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  // Call duration timer while active
  const active = isVoiceCallActive(snapshot.state);
  useEffect(() => {
    if (!active) return;
    setDurationSeconds(0);
    const started = Date.now();
    const id = window.setInterval(() => {
      setDurationSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [active]);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopAiSpeechInternal = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel quirks
      }
    }
    if (aiSpeakingWaveRef.current !== null) {
      window.cancelAnimationFrame(aiSpeakingWaveRef.current);
      aiSpeakingWaveRef.current = null;
    }
  }, []);

  const stopLevelMeter = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    levelRef.current = 0;
    if (mountedRef.current) {
      setLevel(0);
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
  }, [clearTimers]);

  const startLevelMeter = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || !isVoiceCallActive(snapshotRef.current.state)) {
        for (const track of stream.getTracks()) track.stop();
        return null;
      }
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (!mountedRef.current || !isVoiceCallActive(snapshotRef.current.state)) {
            return;
          }
          const st = snapshotRef.current.state;
          if (st === "listening" || st === "user_speaking") {
            analyser.getByteTimeDomainData(buf);
            const rms = computeRmsLevel(buf);
            const smoothed = smoothLevelEma(levelRef.current, rms);
            levelRef.current = smoothed;
            setLevel(smoothed);
          } else if (st === "muted" || st === "processing") {
            levelRef.current = smoothLevelEma(levelRef.current, 0.06);
            setLevel(levelRef.current);
          }
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      }

      return stream;
    } catch (err) {
      if (mountedRef.current) {
        setError(mapMediaError(err));
      }
      return null;
    }
  }, []);

  const submitCapturedTranscript = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      finalBufferRef.current = "";
      if (mountedRef.current) {
        setInterimTranscript("");
      }
      if (!clean) {
        if (snapshotRef.current.state === "user_speaking") {
          dispatch("AI_PROCESSING_DONE_SILENT");
        }
        return;
      }

      stopRecognition();
      dispatch("USER_FINISHED_SPEAKING");
      try {
        await onUtteranceRef.current(clean);
      } catch {
        // Error surfaced by parent copilot state
      }
    },
    [dispatch, stopRecognition]
  );

  // Forward ref to allow mutually recursive listening restart
  const beginListeningRef = useRef<() => void>(() => {});

  const startWebSpeechListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;
    if (
      snapshotRef.current.state !== "listening" ||
      snapshotRef.current.muted
    ) {
      return false;
    }

    stopRecognition();
    finalBufferRef.current = "";
    if (mountedRef.current) {
      setInterimTranscript("");
    }

    const recognition = new Ctor();
    recognition.lang = langToBcp47(langRef.current);
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    const scheduleFlush = (delayMs: number) => {
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      silenceTimerRef.current = window.setTimeout(() => {
        const text = finalBufferRef.current.trim();
        if (text) {
          void submitCapturedTranscript(text);
        }
      }, delayMs);
    };

    recognition.onspeechstart = () => {
      if (snapshotRef.current.state === "listening") {
        dispatch("SPEECH_DETECTED");
      }
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (snapshotRef.current.muted || !isVoiceCallActive(snapshotRef.current.state)) {
        return;
      }
      if (snapshotRef.current.state === "listening") {
        dispatch("SPEECH_DETECTED");
      }

      let interim = "";
      let finals = finalBufferRef.current;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? "";
        if (!transcript) continue;
        if (result.isFinal) {
          finals = `${finals} ${transcript}`.trim();
        } else {
          interim = `${interim} ${transcript}`.trim();
        }
      }
      finalBufferRef.current = finals;
      if (mountedRef.current) {
        setInterimTranscript([finals, interim].filter(Boolean).join(" ").trim());
      }

      // Natural conversational pause (1.35s after final clause) sends the turn
      if (finals && !interim) {
        scheduleFlush(1350);
      } else if (finals || interim) {
        scheduleFlush(2400);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (!mountedRef.current || !isVoiceCallActive(snapshotRef.current.state)) {
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission was denied. Allow mic access or type below.");
        dispatch("END_CALL");
        return;
      }
      if (event.error === "no-speech" || event.error === "aborted") {
        // Normal silence timeout — onend will gently restart listening
        return;
      }
      setError(`Voice recognition issue (${event.error}). You can keep typing or retry.`);
    };

    recognition.onend = () => {
      if (!mountedRef.current) return;
      const pending = finalBufferRef.current.trim();
      if (
        pending &&
        (snapshotRef.current.state === "listening" ||
          snapshotRef.current.state === "user_speaking")
      ) {
        void submitCapturedTranscript(pending);
        return;
      }
      // Keep listening seamlessly during an active unmuted call
      if (
        snapshotRef.current.state === "listening" &&
        !snapshotRef.current.muted
      ) {
        restartTimerRef.current = window.setTimeout(() => {
          if (
            mountedRef.current &&
            snapshotRef.current.state === "listening" &&
            !snapshotRef.current.muted
          ) {
            beginListeningRef.current();
          }
        }, 250);
      }
    };

    try {
      recognition.start();
      return true;
    } catch {
      return false;
    }
  }, [dispatch, stopRecognition, submitCapturedTranscript]);

  const startSarvamRecorderListening = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") return false;
    if (
      snapshotRef.current.state !== "listening" ||
      snapshotRef.current.muted
    ) {
      return false;
    }

    recorderChunksRef.current = [];
    const mime = negotiateAudioMimeType((m) => MediaRecorder.isTypeSupported(m));
    let recorder: MediaRecorder;
    try {
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
    } catch {
      return false;
    }

    recorderRef.current = recorder;
    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        recorderChunksRef.current.push(ev.data);
      }
    };
    recorder.onstop = async () => {
      if (!mountedRef.current || !isVoiceCallActive(snapshotRef.current.state)) {
        return;
      }
      const chunks = recorderChunksRef.current;
      recorderChunksRef.current = [];
      if (chunks.length === 0) return;

      dispatch("USER_FINISHED_SPEAKING");
      const blob = new Blob(chunks, { type: mime || "audio/webm" });
      const form = new FormData();
      form.append("audio", blob, "turn.webm");
      form.append("language", langToBcp47(langRef.current));
      try {
        const res = await fetch("/api/voice/stt", { method: "POST", body: form });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: { transcript: string } }
          | { ok: false; error?: { message?: string } }
          | null;
        if (!mountedRef.current) return;
        if (res.ok && json?.ok && json.data.transcript.trim()) {
          await onUtteranceRef.current(json.data.transcript.trim());
        } else {
          dispatch("AI_PROCESSING_DONE_SILENT");
          beginListeningRef.current();
        }
      } catch {
        if (!mountedRef.current) return;
        dispatch("AI_PROCESSING_DONE_SILENT");
        beginListeningRef.current();
      }
    };

    recorder.start();
    dispatch("SPEECH_DETECTED");
    return true;
  }, [dispatch]);

  const beginListening = useCallback(() => {
    if (
      snapshotRef.current.muted ||
      snapshotRef.current.state !== "listening"
    ) {
      return;
    }
    // Prefer real-time Web SpeechRecognition for low-latency continuous phone call;
    // fall back to Sarvam MediaRecorder when Web SpeechRecognition is absent.
    if (getSpeechRecognitionCtor()) {
      startWebSpeechListening();
      return;
    }
    if (sarvamRef.current) {
      startSarvamRecorderListening();
    }
  }, [startSarvamRecorderListening, startWebSpeechListening]);

  beginListeningRef.current = beginListening;

  const speakWithBrowserTts = useCallback(
    (text: string, bcp47: string): Promise<void> => {
      return new Promise((resolve) => {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          resolve();
          return;
        }
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = bcp47;
          utterance.rate = 1.0;

          const voices = window.speechSynthesis.getVoices();
          const exactVoice =
            voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ??
            voices.find((v) =>
              v.lang.toLowerCase().startsWith(bcp47.slice(0, 2).toLowerCase())
            );
          if (exactVoice) {
            utterance.voice = exactVoice;
          }

          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          utterance.onend = finish;
          utterance.onerror = finish;
          window.speechSynthesis.speak(utterance);
        } catch {
          resolve();
        }
      });
    },
    []
  );

  const speakWithSarvamTts = useCallback(
    async (text: string, bcp47: string): Promise<boolean> => {
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      try {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.slice(0, 480), language: bcp47 }),
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: { audioBase64: string; mimeType: string } }
          | { ok: false }
          | null;
        if (!res.ok || !json || !json.ok) {
          return false;
        }

        await new Promise<void>((resolve, reject) => {
          const el = new Audio(
            `data:${json.data.mimeType};base64,${json.data.audioBase64}`
          );
          ttsAudioRef.current = el;
          const cleanup = () => {
            el.onended = null;
            el.onerror = null;
            if (ttsAudioRef.current === el) ttsAudioRef.current = null;
          };
          el.onended = () => {
            cleanup();
            resolve();
          };
          el.onerror = () => {
            cleanup();
            reject(new Error("Audio playback failed"));
          };
          void el.play().catch((err) => {
            cleanup();
            reject(err);
          });
        });
        return true;
      } catch {
        return false;
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
    },
    []
  );

  const speakAiResponse = useCallback(
    async (rawText: string, overrideLang?: Lang) => {
      const text = rawText.trim();
      if (!text) {
        dispatch("AI_PROCESSING_DONE_SILENT");
        if (snapshotRef.current.state === "listening") {
          beginListeningRef.current();
        }
        return;
      }

      // Guard: never interrupt the user if they are currently speaking
      if (snapshotRef.current.state === "user_speaking") {
        return;
      }
      if (!isVoiceCallActive(snapshotRef.current.state)) {
        return;
      }

      stopRecognition();
      const next = dispatch("AI_SPEAK_START");
      if (next.state !== "ai_speaking") return;

      // Drive a gentle speech-cadence level while AI is speaking
      const startTime = performance.now();
      const animateAiWave = (now: number) => {
        if (
          !mountedRef.current ||
          snapshotRef.current.state !== "ai_speaking"
        ) {
          return;
        }
        const tSec = (now - startTime) / 1000;
        const energy =
          0.26 +
          0.42 *
            Math.abs(Math.sin(tSec * 7.2) * Math.cos(tSec * 2.9));
        setLevel(energy);
        aiSpeakingWaveRef.current = window.requestAnimationFrame(animateAiWave);
      };
      aiSpeakingWaveRef.current = window.requestAnimationFrame(animateAiWave);

      const bcp47 = langToBcp47(overrideLang ?? langRef.current);
      try {
        let spoken = false;
        if (sarvamRef.current) {
          spoken = await speakWithSarvamTts(text, bcp47);
        }
        if (
          !spoken &&
          mountedRef.current &&
          snapshotRef.current.state === "ai_speaking"
        ) {
          await speakWithBrowserTts(text, bcp47);
        }
      } finally {
        if (aiSpeakingWaveRef.current !== null) {
          window.cancelAnimationFrame(aiSpeakingWaveRef.current);
          aiSpeakingWaveRef.current = null;
        }
        if (mountedRef.current && snapshotRef.current.state === "ai_speaking") {
          const after = dispatch("AI_SPEAK_END");
          if (after.state === "listening") {
            beginListeningRef.current();
          }
        }
      }
    },
    [dispatch, speakWithBrowserTts, speakWithSarvamTts, stopRecognition]
  );

  const stopAiSpeech = useCallback(() => {
    stopAiSpeechInternal();
    if (snapshotRef.current.state === "ai_speaking") {
      const after = dispatch("AI_SPEAK_END");
      if (after.state === "listening") {
        beginListeningRef.current();
      }
    }
  }, [dispatch, stopAiSpeechInternal]);

  const interruptAi = useCallback(() => {
    stopAiSpeechInternal();
    const after = dispatch("USER_INTERRUPT");
    if (after.state === "listening") {
      onAnnounceRef.current?.("AI speech stopped. Listening.");
      beginListeningRef.current();
    }
  }, [dispatch, stopAiSpeechInternal]);

  const finishSpeakingNow = useCallback(() => {
    const pending = finalBufferRef.current.trim() || interimTranscript.trim();
    if (pending) {
      void submitCapturedTranscript(pending);
      return;
    }
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  }, [interimTranscript, submitCapturedTranscript]);

  const startCall = useCallback(async () => {
    if (!supported) {
      setError(
        "Live voice call needs Chrome/Edge Speech Recognition or Sarvam voice. You can type anytime below."
      );
      return;
    }
    setError(null);
    stopAiSpeechInternal();
    dispatch("START_CALL");
    onAnnounceRef.current?.("Voice call started. Listening.");
    await startLevelMeter();
    if (mountedRef.current && snapshotRef.current.state === "listening") {
      beginListeningRef.current();
    }
  }, [dispatch, startLevelMeter, stopAiSpeechInternal, supported]);

  const endCall = useCallback(() => {
    stopRecognition();
    stopAiSpeechInternal();
    stopLevelMeter();
    finalBufferRef.current = "";
    if (mountedRef.current) {
      setInterimTranscript("");
    }
    dispatch("END_CALL");
    onAnnounceRef.current?.("Voice call ended.");
  }, [dispatch, stopAiSpeechInternal, stopLevelMeter, stopRecognition]);

  const toggleMute = useCallback(() => {
    if (snapshotRef.current.muted) {
      const after = dispatch("UNMUTE");
      onAnnounceRef.current?.("Microphone unmuted.");
      if (after.state === "listening") {
        beginListeningRef.current();
      }
    } else {
      stopRecognition();
      dispatch("MUTE");
      onAnnounceRef.current?.("Microphone muted.");
    }
  }, [dispatch, stopRecognition]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      stopRecognition();
      stopAiSpeechInternal();
      stopLevelMeter();
    };
  }, [stopAiSpeechInternal, stopLevelMeter, stopRecognition]);

  return {
    callState: snapshot.state,
    active,
    muted: snapshot.muted,
    supported,
    backend,
    level,
    interimTranscript,
    durationSeconds,
    error,
    startCall,
    endCall,
    toggleMute,
    interruptAi,
    finishSpeakingNow,
    speakAiResponse,
    stopAiSpeech,
  };
}
