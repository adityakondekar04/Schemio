"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clampMaxSeconds,
  computeRmsLevel,
  mapMediaError,
  negotiateAudioMimeType,
  smoothLevelEma,
  transitionRecorderState,
  type RecorderEvent,
  type RecorderState,
} from "@/lib/voice/recorder-core";

export interface UseVoiceRecorderOptions {
  language: string;
  onTranscript: (transcript: string, detectedLanguage?: string | null) => void;
  maxSeconds?: number;
}

export interface UseVoiceRecorderResult {
  state: RecorderState;
  supported: boolean;
  level: number;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
  cancel: () => void;
}

export function useVoiceRecorder({
  language,
  onTranscript,
  maxSeconds,
}: UseVoiceRecorderOptions): UseVoiceRecorderResult {
  const effectiveMaxSeconds = clampMaxSeconds(maxSeconds);

  const [state, setState] = useState<RecorderState>("idle");
  const [supported, setSupported] = useState(true);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<RecorderState>("idle");
  const languageRef = useRef(language);
  const onTranscriptRef = useRef(onTranscript);
  const mountedRef = useRef(true);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const discardedRef = useRef(false);
  const mimeTypeRef = useRef("audio/webm");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const levelRef = useRef(0);
  const maxTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  languageRef.current = language;
  onTranscriptRef.current = onTranscript;

  const dispatch = useCallback((event: RecorderEvent) => {
    const next = transitionRecorderState(stateRef.current, event);
    stateRef.current = next;
    if (mountedRef.current) {
      setState(next);
    }
    return next;
  }, []);

  const teardownMedia = useCallback(() => {
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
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
    recorderRef.current = null;
    levelRef.current = 0;
    if (mountedRef.current) {
      setLevel(0);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const hasSupport =
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setSupported(hasSupport);

    return () => {
      mountedRef.current = false;
      discardedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore teardown stop errors
        }
      }
      teardownMedia();
    };
  }, [teardownMedia]);

  const startLevelMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const buffer = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!mountedRef.current || stateRef.current !== "recording") return;
        analyser.getByteTimeDomainData(buffer);
        const rms = computeRmsLevel(buffer);
        const smoothed = smoothLevelEma(levelRef.current, rms);
        levelRef.current = smoothed;
        setLevel(smoothed);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Level meter is decorative; recording still proceeds without it
    }
  }, []);

  const uploadAudio = useCallback(
    async (blob: Blob) => {
      if (blob.size === 0) {
        if (mountedRef.current) {
          setError("Didn't catch that. Please try speaking again.");
        }
        dispatch("ERROR");
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const form = new FormData();
        const ext = blob.type.includes("mp4")
          ? "m4a"
          : blob.type.includes("ogg")
            ? "ogg"
            : "webm";
        form.append("audio", blob, `recording.${ext}`);
        form.append("language", languageRef.current || "unknown");

        const res = await fetch("/api/voice/stt", {
          method: "POST",
          body: form,
          signal: controller.signal,
        });

        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              data: { transcript: string; detectedLanguage?: string | null };
            }
          | { ok: false; error?: { code?: string; message?: string } }
          | null;

        if (!mountedRef.current || controller.signal.aborted) return;

        if (!res.ok || !json || !json.ok) {
          const msg =
            (json && !json.ok ? json.error?.message : undefined) ??
            "Could not transcribe audio. Please try again.";
          setError(msg);
          dispatch("ERROR");
          return;
        }

        const transcript = json.data.transcript.trim();
        if (!transcript) {
          setError("Didn't catch that. Please try again.");
          dispatch("ERROR");
          return;
        }

        setError(null);
        dispatch("TRANSCRIPT_DONE");
        onTranscriptRef.current(transcript, json.data.detectedLanguage ?? null);
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name?: string }).name === "AbortError"
        ) {
          dispatch("CANCEL");
          return;
        }
        if (mountedRef.current) {
          setError("Network error while transcribing. Please try again.");
        }
        dispatch("ERROR");
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [dispatch]
  );

  const stop = useCallback(() => {
    if (stateRef.current !== "recording") return;
    discardedRef.current = false;
    dispatch("STOP_REQUESTED");
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        teardownMedia();
        dispatch("ERROR");
      }
    } else {
      teardownMedia();
      dispatch("ERROR");
    }
  }, [dispatch, teardownMedia]);

  const cancel = useCallback(() => {
    discardedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    chunksRef.current = [];
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors during cancel
      }
    }
    teardownMedia();
    if (mountedRef.current) {
      setError(null);
    }
    dispatch("CANCEL");
  }, [dispatch, teardownMedia]);

  const start = useCallback(async () => {
    if (!supported) {
      setError("Voice recording is not supported in this browser.");
      return;
    }
    if (stateRef.current !== "idle" && stateRef.current !== "error") {
      return;
    }

    setError(null);
    discardedRef.current = false;
    chunksRef.current = [];
    dispatch("REQUEST_START");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (mountedRef.current) {
        setError(mapMediaError(err));
      }
      dispatch("ERROR");
      return;
    }

    // Use a helper read so TypeScript doesn't narrow away mutations made inside dispatch()/cancel()
    const currentAfterPrompt = (): RecorderState => stateRef.current;
    if (!mountedRef.current || currentAfterPrompt() !== "requesting") {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    streamRef.current = stream;

    const negotiatedMime = negotiateAudioMimeType((mime) =>
      MediaRecorder.isTypeSupported(mime)
    );
    mimeTypeRef.current = negotiatedMime || "audio/webm";

    let recorder: MediaRecorder;
    try {
      recorder = negotiatedMime
        ? new MediaRecorder(stream, { mimeType: negotiatedMime })
        : new MediaRecorder(stream);
    } catch (err) {
      teardownMedia();
      if (mountedRef.current) {
        setError(mapMediaError(err));
      }
      dispatch("ERROR");
      return;
    }

    recorderRef.current = recorder;
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0 && !discardedRef.current) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const shouldDiscard = discardedRef.current;
      const blobType = (recorder.mimeType || mimeTypeRef.current)
        .split(";")[0]
        ?.trim() || "audio/webm";
      const collected = chunksRef.current;
      chunksRef.current = [];
      teardownMedia();

      if (shouldDiscard || !mountedRef.current) {
        return;
      }

      const blob = new Blob(collected, { type: blobType });
      void uploadAudio(blob);
    };

    recorder.onerror = () => {
      teardownMedia();
      if (mountedRef.current) {
        setError("Recording failed unexpectedly. Please try again.");
      }
      dispatch("ERROR");
    };

    try {
      recorder.start();
    } catch (err) {
      teardownMedia();
      if (mountedRef.current) {
        setError(mapMediaError(err));
      }
      dispatch("ERROR");
      return;
    }

    dispatch("MIC_GRANTED");
    startLevelMeter(stream);

    maxTimerRef.current = window.setTimeout(() => {
      if (stateRef.current === "recording") {
        stop();
      }
    }, effectiveMaxSeconds * 1000);
  }, [
    dispatch,
    effectiveMaxSeconds,
    startLevelMeter,
    stop,
    supported,
    teardownMedia,
    uploadAudio,
  ]);

  return {
    state,
    supported,
    level,
    error,
    start,
    stop,
    cancel,
  };
}
