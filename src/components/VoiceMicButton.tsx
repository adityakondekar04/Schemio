"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Loader2, Mic, MicOff, Square } from "lucide-react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import type { RecorderState } from "@/lib/voice/recorder-core";

export interface VoiceMicLabels {
  start?: string;
  stop?: string;
  processing?: string;
  unavailable?: string;
  unsupported?: string;
  listeningAnnounce?: string;
  processingAnnounce?: string;
  capturedAnnounce?: string;
}

export interface VoiceMicButtonProps {
  language: string;
  onTranscript: (transcript: string, detectedLanguage?: string | null) => void;
  onAnnounce?: (message: string) => void;
  onStateChange?: (state: RecorderState, level: number, error: string | null) => void;
  disabled?: boolean;
  maxSeconds?: number;
  className?: string;
  labels?: VoiceMicLabels;
}

let cachedVoiceEnabled: { value: boolean; ts: number } | null = null;
let inflightStatusPromise: Promise<boolean> | null = null;
const VOICE_STATUS_ENABLED_TTL_MS = 5 * 60 * 1000;
const VOICE_STATUS_DISABLED_TTL_MS = 15 * 1000;

async function fetchVoiceEnabled(): Promise<boolean> {
  if (cachedVoiceEnabled !== null) {
    const ttl = cachedVoiceEnabled.value
      ? VOICE_STATUS_ENABLED_TTL_MS
      : VOICE_STATUS_DISABLED_TTL_MS;
    if (Date.now() - cachedVoiceEnabled.ts < ttl) {
      return cachedVoiceEnabled.value;
    }
  }
  if (inflightStatusPromise) return inflightStatusPromise;

  inflightStatusPromise = fetch("/api/voice/status", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return false;
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { enabled?: boolean } }
        | null;
      const enabled = Boolean(json?.ok && json.data?.enabled);
      cachedVoiceEnabled = { value: enabled, ts: Date.now() };
      return enabled;
    })
    .catch(() => false)
    .finally(() => {
      inflightStatusPromise = null;
    });

  return inflightStatusPromise;
}

export function VoiceMicButton({
  language,
  onTranscript,
  onAnnounce,
  onStateChange,
  disabled = false,
  maxSeconds = 30,
  className = "",
  labels,
}: VoiceMicButtonProps) {
  const reduced = !!useReducedMotion();
  const [voiceEnabled, setVoiceEnabled] = useState<boolean | null>(
    cachedVoiceEnabled?.value ?? null
  );
  const prevStateRef = useRef<RecorderState>("idle");
  const prevErrorRef = useRef<string | null>(null);

  const recorder = useVoiceRecorder({
    language,
    maxSeconds,
    onTranscript: (transcript, detectedLanguage) => {
      onTranscript(transcript, detectedLanguage);
      onAnnounce?.(labels?.capturedAnnounce ?? "Voice captured");
    },
  });

  useEffect(() => {
    let active = true;
    void fetchVoiceEnabled().then((enabled) => {
      if (active) setVoiceEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    onStateChange?.(recorder.state, recorder.level, recorder.error);

    if (recorder.state !== prevStateRef.current) {
      if (recorder.state === "recording") {
        onAnnounce?.(labels?.listeningAnnounce ?? "Listening…");
      } else if (recorder.state === "processing") {
        onAnnounce?.(labels?.processingAnnounce ?? "Processing…");
      }
      prevStateRef.current = recorder.state;
    }

    if (recorder.error && recorder.error !== prevErrorRef.current) {
      onAnnounce?.(recorder.error);
    }
    prevErrorRef.current = recorder.error;
  }, [
    labels?.listeningAnnounce,
    labels?.processingAnnounce,
    onAnnounce,
    onStateChange,
    recorder.error,
    recorder.level,
    recorder.state,
  ]);

  const isUnavailable = voiceEnabled === false || !recorder.supported;
  const isRecording =
    recorder.state === "recording" || recorder.state === "requesting";
  const isProcessing = recorder.state === "processing";

  const ariaLabel = !recorder.supported
    ? (labels?.unsupported ?? "Voice input not supported in this browser")
    : voiceEnabled === false
      ? (labels?.unavailable ??
        "Voice input unavailable — configure SARVAM_API_KEY to enable")
      : isProcessing
        ? (labels?.processing ?? "Processing voice… click to cancel")
        : isRecording
          ? (labels?.stop ?? "Stop voice recording")
          : (labels?.start ?? "Speak in English, Hindi, or Marathi");

  const handleClick = () => {
    if (disabled) return;
    if (isUnavailable) {
      onAnnounce?.(ariaLabel);
      return;
    }
    if (isProcessing) {
      recorder.cancel();
      return;
    }
    if (isRecording) {
      recorder.stop();
      return;
    }
    void recorder.start();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isRecording}
      aria-busy={isProcessing}
      aria-disabled={disabled || isUnavailable}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`schemio-btn relative inline-flex size-9 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]/40 ${
        disabled || isUnavailable
          ? "cursor-not-allowed text-[var(--color-text-placeholder)]/65 opacity-60"
          : isRecording
            ? "cursor-pointer bg-[var(--color-text-error)] text-white"
            : isProcessing
              ? "cursor-pointer bg-[var(--color-bg-surface-hover)] text-[var(--color-text-heading)]"
              : "cursor-pointer text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
      } ${className}`}
    >
      {isRecording && !reduced && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-[var(--color-text-error)]"
          initial={{ scale: 1, opacity: 0.65 }}
          animate={{ scale: 1.45, opacity: 0 }}
          transition={{ duration: 1.25, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <AnimatePresence initial={false} mode="wait">
        {isUnavailable ? (
          <motion.span
            key="mic-off"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="flex items-center justify-center"
          >
            <MicOff className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
          </motion.span>
        ) : isProcessing ? (
          <motion.span
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="flex items-center justify-center"
          >
            <Loader2
              className={`h-[16px] w-[16px] shrink-0 ${reduced ? "" : "animate-spin"}`}
              strokeWidth={2}
              aria-hidden="true"
            />
          </motion.span>
        ) : isRecording ? (
          <motion.span
            key="stop"
            initial={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="flex items-center justify-center"
          >
            <Square className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
          </motion.span>
        ) : (
          <motion.span
            key="mic"
            initial={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="flex items-center justify-center"
          >
            <Mic className="h-[17px] w-[17px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
