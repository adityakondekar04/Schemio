"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  Loader2,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  PromptBox,
  type PromptBoxStatus,
  type PromptEffort,
} from "@/components/ui/prompt-box";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { useSpeech } from "@/hooks/useSpeech";
import { langToBcp47, t, type Lang } from "@/lib/i18n";
import type { FactKey } from "@/lib/types/facts";
import type { RecorderState } from "@/lib/voice/recorder-core";
import type {
  CopilotMessage,
  CopilotNextQuestion,
  CopilotStarterChip,
  CopilotStatus,
} from "./copilot-state";
import { consumeHeroHandoff } from "./HeroHandoff";
import { AnswerQuickChips, StarterQuickChips } from "./QuickChips";
import { WhyTag } from "./WhyTag";

const MIC_SPRING = { type: "spring", duration: 0.35, bounce: 0.15 } as const;

interface ChatPaneProps {
  sessionId: string | null;
  lang: Lang;
  messages: CopilotMessage[];
  nextQuestion: CopilotNextQuestion | null;
  starterChips: CopilotStarterChip[];
  status: CopilotStatus;
  error: string | null;
  onSendMessage: (text: string) => Promise<void>;
  onAnswerChip: (fact: FactKey, value: unknown, label?: string) => Promise<void>;
  onSkipFact: (fact: FactKey) => Promise<void>;
  onRetry: () => Promise<void>;
  onLanguageHint: (lang: Lang) => Promise<void>;
  onAnnounce: (message: string) => void;
}

export function ChatPane({
  sessionId,
  lang,
  messages,
  nextQuestion,
  starterChips,
  status,
  error,
  onSendMessage,
  onAnswerChip,
  onSkipFact,
  onRetry,
  onLanguageHint,
  onAnnounce,
}: ChatPaneProps) {
  const reduced = !!useReducedMotion();
  const [composerValue, setComposerValue] = useState("");
  const [micState, setMicState] = useState<RecorderState>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null
  );

  const handoffConsumedRef = useRef(false);
  const lastSpokenIdRef = useRef<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const { speak, stop, isSpeaking, readAloud, setReadAloud } = useSpeech();

  const isBusy = status === "sending" || status === "booting";
  const promptStatus: PromptBoxStatus = status === "sending" ? "streaming" : "idle";
  const hasUserTurn = messages.some((m) => m.role === "user");

  // Auto-scroll to newest turn without fighting user keyboard scroll
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "end",
    });
  }, [messages.length, nextQuestion?.fact, status, reduced]);

  // Consume Hero handoff exactly once (strict-mode-safe ref guard)
  useEffect(() => {
    if (!sessionId || handoffConsumedRef.current) return;
    handoffConsumedRef.current = true;
    const handoff = consumeHeroHandoff();
    if (!handoff) return;

    void (async () => {
      if (handoff.language !== lang) {
        await onLanguageHint(handoff.language);
      }
      await onSendMessage(handoff.text);
    })();
  }, [sessionId, lang, onLanguageHint, onSendMessage]);

  // Auto-speak new assistant prompt when Read Aloud toggle is enabled
  useEffect(() => {
    if (!readAloud) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    if (!latestAssistant || latestAssistant.id === lastSpokenIdRef.current) {
      return;
    }
    lastSpokenIdRef.current = latestAssistant.id;
    setSpeakingMessageId(latestAssistant.id);
    void speak(latestAssistant.content, langToBcp47(lang)).finally(() => {
      setSpeakingMessageId((curr) =>
        curr === latestAssistant.id ? null : curr
      );
    });
  }, [messages, readAloud, lang, speak]);

  useEffect(() => {
    if (!isSpeaking) {
      setSpeakingMessageId(null);
    }
  }, [isSpeaking]);

  const handleToggleReadAloud = () => {
    const next = !readAloud;
    setReadAloud(next);
    if (!next) {
      setSpeakingMessageId(null);
    }
    onAnnounce(
      t(lang, next ? "chat.readAloudOn" : "chat.readAloudOff")
    );
  };

  const handleSpeakBubble = (msg: CopilotMessage) => {
    if (isSpeaking && speakingMessageId === msg.id) {
      stop();
      setSpeakingMessageId(null);
      return;
    }
    lastSpokenIdRef.current = msg.id;
    setSpeakingMessageId(msg.id);
    void speak(msg.content, langToBcp47(lang)).finally(() => {
      setSpeakingMessageId((curr) => (curr === msg.id ? null : curr));
    });
  };

  const handleSubmit = (prompt: string, _effort: PromptEffort) => {
    const clean = prompt.trim();
    if (!clean || isBusy) return;
    setComposerValue("");
    setMicError(null);
    void onSendMessage(clean);
  };

  const handleTranscript = useCallback((transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    setComposerValue((prev) => {
      const base = prev.trimEnd();
      return base ? `${base} ${clean}` : clean;
    });
    setMicError(null);
  }, []);

  const handleMicStateChange = useCallback(
    (nextState: RecorderState, nextLevel: number, nextError: string | null) => {
      setMicState(nextState);
      setMicLevel(nextLevel);
      setMicError(nextError);
    },
    []
  );

  const isRecording = micState === "recording" || micState === "requesting";
  const isProcessing = micState === "processing";
  const barMultipliers = [0.72, 1, 0.8];

  const listeningIndicator = (
    <AnimatePresence initial={false} mode="popLayout">
      {isRecording && (
        <motion.div
          key="listening"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          transition={reduced ? { duration: 0.15 } : MIC_SPRING}
          className="inline-flex min-w-0 items-center gap-2 rounded-full bg-[var(--color-bg-surface-hover)] px-2.5 py-1 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
        >
          <span
            aria-hidden="true"
            className="flex h-3 items-center gap-[2px] text-[var(--color-text-error)]"
          >
            {barMultipliers.map((mult, bar) => {
              const scaleY = reduced
                ? 0.65
                : Math.min(1, Math.max(0.28, 0.28 + micLevel * 0.72 * mult));
              return (
                <span
                  key={bar}
                  className="w-[2.5px] origin-center rounded-full bg-current transition-transform duration-75"
                  style={{ height: 10, transform: `scaleY(${scaleY})` }}
                />
              );
            })}
          </span>
          <span className="truncate">{t(lang, "voice.listening")}</span>
        </motion.div>
      )}
      {isProcessing && (
        <motion.div
          key="processing"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
          transition={reduced ? { duration: 0.15 } : MIC_SPRING}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[var(--color-bg-surface-hover)] px-2.5 py-1 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
        >
          <Loader2
            className={`h-3 w-3 shrink-0 ${reduced ? "" : "animate-spin"}`}
            aria-hidden="true"
          />
          <span className="truncate">{t(lang, "voice.processingShort")}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const micButton = (
    <VoiceMicButton
      language={langToBcp47(lang)}
      onTranscript={handleTranscript}
      onAnnounce={onAnnounce}
      onStateChange={handleMicStateChange}
      labels={{
        start: t(lang, "voice.start"),
        stop: t(lang, "voice.stop"),
        processing: t(lang, "voice.processing"),
        unavailable: t(lang, "voice.unavailable"),
        listeningAnnounce: t(lang, "voice.listening"),
        processingAnnounce: t(lang, "voice.processingShort"),
        capturedAnnounce: t(lang, "voice.captured"),
      }}
    />
  );

  const efforts: PromptEffort[] = [{ id: "verify", label: t(lang, "copilot.title"), color: "#758A59" }];

  return (
    <section
      aria-label={t(lang, "chat.logLabel")}
      className="flex h-full min-h-0 flex-col bg-[var(--color-bg-base)] lg:border-e lg:border-[var(--color-border-subtle)]"
    >
      {/* Subtle chat sub-toolbar with Read Aloud toggle */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-4 py-2.5 sm:px-5">
        <span className="truncate text-[0.8125rem] font-medium text-[var(--color-text-secondary)]">
          {t(lang, "chat.logLabel")}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={readAloud}
          onClick={handleToggleReadAloud}
          className={`schemio-btn inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[0.75rem] font-medium transition-colors ${
            readAloud
              ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
              : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          }`}
        >
          {readAloud ? (
            <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{t(lang, "chat.readAloud")}</span>
        </button>
      </div>

      {/* Scrollable conversation log */}
      <div
        role="log"
        aria-live="polite"
        aria-label={t(lang, "chat.logLabel")}
        tabIndex={0}
        className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 focus:outline-none sm:px-5"
      >
        {status === "booting" && messages.length === 0 && (
          <div className="space-y-3" aria-hidden="true">
            <div className="h-16 w-4/5 animate-pulse rounded-2xl bg-[var(--color-bg-surface-muted)]" />
            <div className="h-10 w-2/3 animate-pulse rounded-full bg-[var(--color-bg-surface-muted)]" />
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === "system") {
            return (
              <div key={msg.id} className="flex justify-center">
                <p className="max-w-[92%] rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)] px-3 py-1 text-center text-[0.75rem] leading-[1.4] text-[var(--color-text-secondary)]">
                  {msg.content}
                </p>
              </div>
            );
          }

          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex flex-col items-end gap-1">
                <div
                  className={`max-w-[85%] rounded-2xl rounded-ee-sm px-4 py-2.5 text-[0.9375rem] leading-[1.5] break-words ${
                    msg.failed
                      ? "border border-[var(--color-text-error)]/40 bg-[var(--color-text-error)]/10 text-[var(--color-text-heading)]"
                      : "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                  }`}
                >
                  {msg.content}
                </div>
                {msg.failed && (
                  <button
                    type="button"
                    onClick={() => void onRetry()}
                    className="schemio-btn inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-medium text-[var(--color-text-error)] hover:bg-[var(--color-text-error)]/10"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{t(lang, "chat.retry")}</span>
                  </button>
                )}
              </div>
            );
          }

          const isThisSpeaking = isSpeaking && speakingMessageId === msg.id;

          return (
            <div key={msg.id} className="flex flex-col items-start gap-1">
              <div className="flex max-w-[90%] items-start gap-2">
                <div className="min-w-0 rounded-2xl rounded-es-sm border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3 text-[0.9375rem] leading-[1.55] text-[var(--color-text-heading)] break-words">
                  {msg.content}
                </div>
                <button
                  type="button"
                  onClick={() => handleSpeakBubble(msg)}
                  aria-label={
                    isThisSpeaking
                      ? t(lang, "chat.stopSpeaking")
                      : t(lang, "chat.speakBubble")
                  }
                  className={`schemio-btn mt-1 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors ${
                    isThisSpeaking
                      ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                  }`}
                >
                  {isThisSpeaking ? (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          );
        })}

        {status === "sending" && (
          <div className="flex items-center gap-2 text-[0.8125rem] text-[var(--color-text-secondary)]">
            <Loader2
              className={`h-3.5 w-3.5 shrink-0 ${reduced ? "" : "animate-spin"}`}
              aria-hidden="true"
            />
            <span>{t(lang, "chat.sending")}</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Bottom docked WhyTag + Chips + Composer */}
      <div className="shrink-0 space-y-3 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
        {nextQuestion && (
          <div className="space-y-2">
            <WhyTag text={nextQuestion.why} />
            <AnswerQuickChips
              lang={lang}
              chips={nextQuestion.chips}
              disabled={isBusy}
              onSelect={(chip) =>
                void onAnswerChip(nextQuestion.fact, chip.value, chip.label)
              }
              onNotSure={() => void onSkipFact(nextQuestion.fact)}
            />
          </div>
        )}

        {!nextQuestion && !hasUserTurn && starterChips.length > 0 && (
          <StarterQuickChips
            lang={lang}
            chips={starterChips}
            disabled={isBusy}
            onSelect={(chip) => void onSendMessage(chip.message)}
          />
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-3.5 py-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="break-words">{error}</span>
            </span>
            <button
              type="button"
              onClick={() => void onRetry()}
              className="schemio-btn inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-text-error)]/40 bg-[var(--color-bg-surface)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-error)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t(lang, "chat.retry")}</span>
            </button>
          </div>
        )}

        {micError && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-3.5 py-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
          >
            {micError}
          </p>
        )}

        <PromptBox
          value={composerValue}
          onValueChange={setComposerValue}
          onSubmit={handleSubmit}
          status={promptStatus}
          efforts={efforts}
          placeholder={[
            t(lang, "chat.placeholder1"),
            t(lang, "chat.placeholder2"),
            t(lang, "chat.placeholder3"),
          ]}
          hint={t(lang, "chat.hint")}
          actions={listeningIndicator}
          endActions={micButton}
          disabled={status === "booting"}
          inputProps={{
            "aria-label": t(lang, "chat.composerLabel"),
            name: "copilot-message",
          }}
          className="w-full"
        />
      </div>
    </section>
  );
}
