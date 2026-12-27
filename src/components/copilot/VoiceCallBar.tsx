"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Hand,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type { UseVoiceCallResult } from "@/hooks/useVoiceCall";
import type { Lang } from "@/lib/i18n";
import { formatCallDuration, type VoiceCallState } from "@/lib/voice/call-fsm";

interface VoiceCallBarProps {
  lang: Lang;
  voice: UseVoiceCallResult;
  isBusy: boolean;
}

const BAR_COUNT = 26;
const BAR_IDS = Array.from({ length: BAR_COUNT }, (_, i) => `vbar-${i}`);
const REST_LEVEL = 0.16;

const STATE_COPY: Record<Lang, Record<VoiceCallState, string>> = {
  en: {
    idle: "Voice ready",
    listening: "Listening — speak naturally",
    user_speaking: "You are speaking...",
    processing: "AI is thinking...",
    ai_speaking: "Schemio AI is speaking",
    muted: "Microphone muted",
    ended: "Call ended",
  },
  hi: {
    idle: "वॉइस तैयार",
    listening: "सुन रहे हैं — स्वाभाविक बोलें",
    user_speaking: "आप बोल रहे हैं...",
    processing: "AI जवाब तैयार कर रहा है...",
    ai_speaking: "Schemio AI बोल रहा है",
    muted: "माइक्रोफ़ोन म्यूट है",
    ended: "कॉल समाप्त",
  },
  mr: {
    idle: "व्हॉइस तयार",
    listening: "ऐकत आहे — नैसर्गिक बोला",
    user_speaking: "तुम्ही बोलत आहात...",
    processing: "AI उत्तर तयार करत आहे...",
    ai_speaking: "Schemio AI बोलत आहे",
    muted: "मायक्रोफोन म्यूट आहे",
    ended: "कॉल संपला",
  },
};

const LABELS: Record<
  Lang,
  {
    you: string;
    ai: string;
    mute: string;
    unmute: string;
    interrupt: string;
    sendNow: string;
    endCall: string;
  }
> = {
  en: {
    you: "You",
    ai: "AI",
    mute: "Mute",
    unmute: "Unmute",
    interrupt: "Interrupt",
    sendNow: "Send",
    endCall: "End",
  },
  hi: {
    you: "आप",
    ai: "AI",
    mute: "म्यूट",
    unmute: "अनम्यूट",
    interrupt: "रोकें",
    sendNow: "भेजें",
    endCall: "बंद",
  },
  mr: {
    you: "तुम्ही",
    ai: "AI",
    mute: "म्यूट",
    unmute: "अनम्यूट",
    interrupt: "थांबवा",
    sendNow: "पाठवा",
    endCall: "बंद",
  },
};

/**
 * Compact live phone-call dock that appears right above the chat composer
 * ONLY while a live voice call is active (triggered directly from the composer's
 * voice button). Uses Kokonut UI `ai-voice` waveform mechanics driven by real mic RMS.
 */
export function VoiceCallBar({ lang, voice, isBusy }: VoiceCallBarProps) {
  const reduced = !!useReducedMotion();
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const samplesRef = useRef<number[]>(BAR_IDS.map(() => REST_LEVEL));
  const levelRef = useRef(voice.level);
  levelRef.current = voice.level;

  const copy = LABELS[lang] ?? LABELS.en;
  const effectiveState: VoiceCallState =
    voice.active && isBusy && voice.callState !== "ai_speaking"
      ? "processing"
      : voice.callState;
  const statusText =
    STATE_COPY[lang]?.[effectiveState] ?? STATE_COPY.en[effectiveState];

  useEffect(() => {
    if (!voice.active) return;

    if (reduced) {
      barRefs.current.forEach((el, idx) => {
        if (el) {
          const val = 0.25 + 0.45 * Math.abs(Math.sin(idx * 0.6));
          el.style.transform = `scaleY(${val.toFixed(3)})`;
        }
      });
      return;
    }

    let rafId = 0;
    let lastPush = performance.now();
    const tick = (now: number) => {
      if (now - lastPush >= 75) {
        lastPush = now;
        const live = Math.max(REST_LEVEL, Math.min(1, levelRef.current));
        const arr = samplesRef.current;
        arr.shift();
        arr.push(live);
        barRefs.current.forEach((el, idx) => {
          if (el) {
            el.style.transform = `scaleY(${(arr[idx] ?? REST_LEVEL).toFixed(3)})`;
          }
        });
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [voice.active, reduced]);

  // Render nothing when not actively on a call (launcher is inside the composer!)
  if (!voice.active) {
    return null;
  }

  const userActive =
    effectiveState === "listening" || effectiveState === "user_speaking";
  const aiActive =
    effectiveState === "ai_speaking" || effectiveState === "processing";

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, y: 8 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      role="region"
      aria-label="Live voice call controls"
      className="rounded-[20px] border border-[var(--color-accent-solid)]/30 bg-[var(--color-bg-elevated)] px-3.5 py-2.5 shadow-[var(--shadow-popover)]"
    >
      {/* Compact single-surface phone call row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Presence + Status */}
        <div className="flex min-w-0 items-center gap-2">
          <span
            title={copy.you}
            className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors ${
              userActive && !voice.muted
                ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)]/14 text-[var(--color-accent-solid)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] text-[var(--color-text-secondary)]"
            }`}
          >
            {effectiveState === "user_speaking" && !reduced && (
              <span
                aria-hidden="true"
                className="absolute inset-0 animate-ping rounded-full bg-[var(--color-accent-solid)]/25"
              />
            )}
            <User className="relative h-3.5 w-3.5" aria-hidden="true" />
          </span>

          <span
            title={copy.ai}
            className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors ${
              aiActive
                ? "border-[var(--color-badge-eligible-text)] bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] text-[var(--color-text-secondary)]"
            }`}
          >
            {effectiveState === "ai_speaking" && !reduced && (
              <span
                aria-hidden="true"
                className="absolute inset-0 animate-ping rounded-full bg-[var(--color-badge-eligible-text)]/20"
              />
            )}
            {effectiveState === "processing" ? (
              <Loader2
                className={`relative h-3.5 w-3.5 ${reduced ? "" : "animate-spin"}`}
                aria-hidden="true"
              />
            ) : (
              <Sparkles className="relative h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>

          <output
            aria-live="polite"
            className="min-w-0 truncate text-[0.75rem] font-semibold text-[var(--color-text-heading)]"
          >
            {statusText}
          </output>

          <span className="shrink-0 font-mono text-[0.75rem] text-[var(--color-text-secondary)] tabular-nums">
            {formatCallDuration(voice.durationSeconds)}
          </span>
        </div>

        {/* Live Waveform */}
        <div
          aria-hidden="true"
          className="hidden h-6 min-w-[110px] max-w-[160px] flex-1 items-center justify-center gap-[2.5px] overflow-hidden rounded-full bg-[var(--color-bg-base)] px-2.5 sm:flex"
        >
          {BAR_IDS.map((id, idx) => (
            <span
              key={id}
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              style={{ transform: `scaleY(${REST_LEVEL})` }}
              className={`h-4 w-[2.5px] shrink-0 origin-center rounded-full transition-colors ${
                effectiveState === "ai_speaking"
                  ? "bg-[var(--color-badge-eligible-text)]"
                  : effectiveState === "muted"
                    ? "bg-[var(--color-border-strong)]"
                    : "bg-[var(--color-accent-solid)]"
              }`}
            />
          ))}
        </div>

        {/* Call action controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {effectiveState === "user_speaking" && voice.interimTranscript && (
            <button
              type="button"
              onClick={voice.finishSpeakingNow}
              className="schemio-btn inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[var(--color-accent-solid)] px-2.5 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)]"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              <span>{copy.sendNow}</span>
            </button>
          )}

          {effectiveState === "ai_speaking" && (
            <button
              type="button"
              onClick={voice.interruptAi}
              className="schemio-btn inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)]/10 px-2.5 text-[0.75rem] font-semibold text-[var(--color-accent-solid)]"
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.interrupt}</span>
            </button>
          )}

          <button
            type="button"
            onClick={voice.toggleMute}
            aria-pressed={voice.muted}
            aria-label={voice.muted ? copy.unmute : copy.mute}
            className={`schemio-btn inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[0.75rem] font-medium transition-colors ${
              voice.muted
                ? "border-[var(--color-text-error)]/40 bg-[var(--color-text-error)]/10 text-[var(--color-text-error)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
            }`}
          >
            {voice.muted ? (
              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {voice.muted ? copy.unmute : copy.mute}
            </span>
          </button>

          <button
            type="button"
            onClick={voice.endCall}
            aria-label={copy.endCall}
            className="schemio-btn inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[var(--color-text-error)] px-2.5 text-[0.75rem] font-semibold text-white hover:opacity-90"
          >
            <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.endCall}</span>
          </button>
        </div>
      </div>

      {/* Live transcription caption while speaking */}
      <AnimatePresence>
        {voice.interimTranscript && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-2 truncate rounded-xl bg-[var(--color-bg-base)] px-3 py-1.5 text-[0.8125rem] italic text-[var(--color-text-primary)]"
          >
            &ldquo;{voice.interimTranscript}&rdquo;
          </motion.p>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
