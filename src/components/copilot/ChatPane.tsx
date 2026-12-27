"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { SchemioLogo } from "@/components/SchemioLogo";
import {
  PromptBox,
  type PromptBoxStatus,
  type PromptEffort,
} from "@/components/ui/prompt-box";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { useSpeech } from "@/hooks/useSpeech";
import { langToBcp47, t, type Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import type { RecorderState } from "@/lib/voice/recorder-core";
import type {
  CopilotMessage,
  CopilotNextQuestion,
  CopilotStarterChip,
  CopilotStatus,
} from "./copilot-state";
import { QuestionCard } from "./QuestionCard";
import { TraceStep } from "./TraceStep";

const MIC_SPRING = { type: "spring", duration: 0.35, bounce: 0.15 } as const;

interface ChatPaneProps {
  sessionId: string | null;
  lang: Lang;
  messages: CopilotMessage[];
  facts: UserProfileFacts;
  catalog: readonly SchemeRuleDocument[];
  nextQuestion: CopilotNextQuestion | null;
  starterChips: CopilotStarterChip[];
  status: CopilotStatus;
  error: string | null;
  onSendMessage: (
    text: string,
    detailLevel?: "quick" | "deep"
  ) => Promise<void>;
  onStopTurn: () => void;
  onAnswerChip: (fact: FactKey, value: unknown, label?: string) => Promise<void>;
  onSkipFact: (fact: FactKey) => Promise<void>;
  onRetry: () => Promise<void>;
  onInspectScheme: (slug: string) => void;
  onAnnounce: (message: string) => void;
}

export function ChatPane({
  sessionId: _sessionId,
  lang,
  messages,
  facts,
  catalog,
  nextQuestion,
  starterChips,
  status,
  error,
  onSendMessage,
  onStopTurn,
  onAnswerChip,
  onSkipFact,
  onRetry,
  onInspectScheme,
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);

  const lastSpokenIdRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { speak, stop, isSpeaking, readAloud, setReadAloud } = useSpeech();

  const catalogMap = useMemo(
    () => new Map(catalog.map((s) => [s.slug, s])),
    [catalog]
  );

  const savedFactCount = useMemo(
    () =>
      Object.values(facts).filter((v) => v !== undefined && v !== null).length,
    [facts]
  );

  const isBusy = status === "sending" || status === "booting";
  const promptStatus: PromptBoxStatus =
    status === "sending" ? "streaming" : "idle";
  const hasConversation = messages.length > 0;
  const showWelcomeCanvas = !hasConversation && status !== "booting";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpLatest(distanceFromBottom > 160);
  }, []);

  const scrollToLatest = useCallback(() => {
    scrollEndRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "end",
    });
  }, [reduced]);

  useEffect(() => {
    if (!hasConversation) return;
    scrollToLatest();
  }, [hasConversation, messages.length, nextQuestion?.fact, status, scrollToLatest]);

  // Auto-speak new assistant reply when Read Aloud is enabled
  useEffect(() => {
    if (!readAloud || !hasConversation) return;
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
  }, [messages, readAloud, hasConversation, lang, speak]);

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
    onAnnounce(t(lang, next ? "chat.readAloudOn" : "chat.readAloudOff"));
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

  const handleCopy = async (msg: CopilotMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      onAnnounce(t(lang, "chat.copied"));
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((curr) => (curr === msg.id ? null : curr));
      }, 1600);
    } catch {
      // Ignore blocked clipboard
    }
  };

  const handleSubmit = (prompt: string, effort: PromptEffort) => {
    const clean = prompt.trim();
    if (!clean || isBusy) return;
    setComposerValue("");
    setMicError(null);
    const detailLevel: "quick" | "deep" =
      effort.id === "deep" ? "deep" : "quick";
    void onSendMessage(clean, detailLevel);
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

  const efforts: PromptEffort[] = [
    { id: "quick", label: t(lang, "chat.effortQuick"), color: "#758A59" },
    { id: "deep", label: t(lang, "chat.effortDeep"), color: "#55673F" },
  ];

  const composerElement = (
    <PromptBox
      value={composerValue}
      onValueChange={setComposerValue}
      onSubmit={handleSubmit}
      onStop={onStopTurn}
      status={promptStatus}
      efforts={efforts}
      placeholder={[
        t(lang, "chat.placeholder1"),
        t(lang, "chat.placeholder2"),
        t(lang, "chat.placeholder3"),
      ]}
      hint={t(lang, "chat.holdHint")}
      actions={
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={readAloud}
            onClick={handleToggleReadAloud}
            aria-label={t(
              lang,
              readAloud ? "chat.readAloudOn" : "chat.readAloudOff"
            )}
            title={t(lang, "chat.readAloud")}
            className={`schemio-btn inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-medium transition-colors ${
              readAloud
                ? "bg-[var(--color-accent-solid)]/14 text-[var(--color-accent-solid)]"
                : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            {readAloud ? (
              <Volume2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{t(lang, "chat.readAloud")}</span>
          </button>
          {listeningIndicator}
        </div>
      }
      endActions={micButton}
      disabled={status === "booting"}
      inputProps={{
        "aria-label": t(lang, "chat.composerLabel"),
        name: "copilot-message",
      }}
      className="w-full"
    />
  );

  // Welcome state: centered inline PromptBox (Claude / Perplexity rhythm)
  if (showWelcomeCanvas) {
    return (
      <section
        aria-label={t(lang, "chat.logLabel")}
        className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain bg-[var(--color-bg-base)] px-4 py-8 sm:px-8"
      >
        <div className="mx-auto my-auto flex w-full max-w-[640px] flex-col items-center">
          <SchemioLogo className="mb-5 h-9 w-9" />

          <h2 className="text-center font-serif text-[clamp(2rem,3.6vw,2.625rem)] font-normal leading-[1.1] tracking-[-0.02em] text-[var(--color-text-heading)]">
            {t(lang, "welcome.headline")}
          </h2>
          <p className="mt-2.5 max-w-[44ch] text-center text-[0.9375rem] leading-[1.55] text-[var(--color-text-secondary)]">
            {t(lang, "welcome.subtitle")}
          </p>

          {savedFactCount > 0 && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] py-1 pe-3 ps-2.5 text-[0.75rem] text-[var(--color-text-secondary)]">
              <UserCheck
                className="h-3.5 w-3.5 shrink-0 text-[var(--color-badge-eligible-text)]"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {t(lang, "dossier.profileLoaded", { count: savedFactCount })}
              </span>
              <Link
                href="/profile"
                className="font-semibold text-[var(--color-accent-solid)] no-underline hover:underline"
              >
                {t(lang, "dossier.editProfile")}
              </Link>
            </div>
          )}

          {/* Inline centered Rare UI PromptBox */}
          <div className="mt-7 w-full space-y-3">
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
                  className="schemio-btn inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-text-error)]/40 bg-[var(--color-bg-elevated)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-error)]"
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

            {composerElement}

            {/* If signed-in profile already generated a high-value next question, surface it directly */}
            {nextQuestion ? (
              <QuestionCard
                lang={lang}
                question={nextQuestion}
                disabled={isBusy}
                onSelect={(chip) =>
                  void onAnswerChip(nextQuestion.fact, chip.value, chip.label)
                }
                onNotSure={() => void onSkipFact(nextQuestion.fact)}
              />
            ) : (
              starterChips.length > 0 && (
                <div
                  role="group"
                  aria-label={t(lang, "chat.chipsGroupLabel")}
                  className="flex flex-wrap justify-center gap-2 pt-1"
                >
                  {starterChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onSendMessage(chip.message, "quick")}
                      className="schemio-btn inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3.5 text-[0.8125rem] font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-border-strong)] hover:text-[var(--color-text-heading)] disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={t(lang, "chat.logLabel")}
      className="relative flex h-full min-h-0 flex-col bg-[var(--color-bg-base)]"
    >
      {/* Editorial scrollable thread */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-label={t(lang, "chat.logLabel")}
        tabIndex={0}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain focus:outline-none"
      >
        <div className="mx-auto max-w-[680px] space-y-6 px-4 pb-8 pt-6 sm:px-6">
          {status === "booting" && messages.length === 0 && (
            <div className="space-y-3 pt-4" aria-hidden="true">
              <div className="h-4 w-2/3 animate-pulse rounded-md bg-[var(--color-bg-surface-hover)]" />
              <div className="h-4 w-1/2 animate-pulse rounded-md bg-[var(--color-bg-surface-hover)]" />
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === "system") {
              return (
                <p
                  key={msg.id}
                  className="text-center text-[0.75rem] leading-[1.4] text-[var(--color-text-secondary)]"
                >
                  {msg.content}
                </p>
              );
            }

            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex flex-col items-end">
                  <div
                    className={`max-w-[82%] rounded-[20px] rounded-ee-md px-4 py-2.5 text-[0.9375rem] leading-[1.55] break-words ${
                      msg.failed
                        ? "border border-[var(--color-text-error)]/40 bg-[var(--color-text-error)]/10 text-[var(--color-text-heading)]"
                        : "border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-heading)] shadow-[var(--shadow-dash-surface)]"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            }

            const isThisSpeaking = isSpeaking && speakingMessageId === msg.id;
            const isCopied = copiedId === msg.id;

            return (
              <article key={msg.id} className="group flex items-start gap-3">
                <div
                  aria-hidden="true"
                  className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
                >
                  <SchemioLogo className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  {msg.trace && <TraceStep lang={lang} trace={msg.trace} />}

                  <p className="whitespace-pre-line text-[0.9375rem] leading-[1.7] text-[var(--color-text-heading)] break-words">
                    {msg.content}
                  </p>

                  {/* Connected inline eligible scheme links -> jumps directly to Dossier proof */}
                  {msg.eligibleSlugs && msg.eligibleSlugs.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.eligibleSlugs.slice(0, 3).map((slug) => {
                        const doc = catalogMap.get(slug);
                        const name = doc ? getLocalizedSchemeName(doc, lang) : slug;
                        return (
                          <button
                            key={slug}
                            type="button"
                            onClick={() => onInspectScheme(slug)}
                            className="schemio-btn inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] transition-colors hover:border-[var(--color-accent-solid)]"
                          >
                            <CheckCircle2
                              className="h-3 w-3 shrink-0 text-[var(--color-badge-eligible-text)]"
                              aria-hidden="true"
                            />
                            <span className="max-w-[220px] truncate">{name}</span>
                            <ArrowUpRight
                              className="h-3 w-3 shrink-0 text-[var(--color-text-placeholder)]"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Subtle message toolbar */}
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleSpeakBubble(msg)}
                      aria-label={
                        isThisSpeaking
                          ? t(lang, "chat.stopSpeaking")
                          : t(lang, "chat.speakBubble")
                      }
                      title={
                        isThisSpeaking
                          ? t(lang, "chat.stopSpeaking")
                          : t(lang, "chat.speakBubble")
                      }
                      className={`schemio-btn inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                        isThisSpeaking
                          ? "bg-[var(--color-accent-solid)]/14 text-[var(--color-accent-solid)]"
                          : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                      }`}
                    >
                      {isThisSpeaking ? (
                        <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopy(msg)}
                      aria-label={t(lang, isCopied ? "chat.copied" : "chat.copy")}
                      title={t(lang, isCopied ? "chat.copied" : "chat.copy")}
                      className="schemio-btn inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                    >
                      {isCopied ? (
                        <Check
                          className="h-3.5 w-3.5 text-[var(--color-badge-eligible-text)]"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>

                    <span className="ms-1 inline-flex items-center gap-1 text-[0.6875rem] text-[var(--color-text-placeholder)]">
                      <ShieldCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t(lang, "chat.groundedBadge")}</span>
                    </span>
                  </div>
                </div>
              </article>
            );
          })}

          {status === "sending" && (
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
              >
                <SchemioLogo className="h-4 w-4" />
              </div>
              <span className="inline-flex items-center gap-2 text-[0.8125rem] text-[var(--color-text-secondary)]">
                <Loader2
                  className={`h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)] ${
                    reduced ? "" : "animate-spin"
                  }`}
                  aria-hidden="true"
                />
                <span>{t(lang, "trace.liveReading")}</span>
              </span>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Jump to latest floating pill */}
      <AnimatePresence>
        {showJumpLatest && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            onClick={scrollToLatest}
            aria-label={t(lang, "chat.jumpLatest")}
            className="schemio-btn absolute bottom-[152px] left-1/2 z-20 inline-flex h-8 -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 text-[0.75rem] font-medium text-[var(--color-text-heading)] shadow-[var(--shadow-popover)]"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t(lang, "chat.jumpLatest")}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Bottom Dock with smooth top fade mask */}
      <div className="relative shrink-0 bg-[var(--color-bg-base)] px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-7 inset-x-0 h-7 bg-gradient-to-b from-transparent to-[var(--color-bg-base)]"
        />
        <div className="mx-auto max-w-[680px] space-y-2.5">
          <AnimatePresence mode="wait">
            {nextQuestion && (
              <QuestionCard
                key={nextQuestion.fact}
                lang={lang}
                question={nextQuestion}
                disabled={isBusy}
                onSelect={(chip) =>
                  void onAnswerChip(nextQuestion.fact, chip.value, chip.label)
                }
                onNotSure={() => void onSkipFact(nextQuestion.fact)}
              />
            )}
          </AnimatePresence>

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
                className="schemio-btn inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-text-error)]/40 bg-[var(--color-bg-elevated)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-error)]"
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

          {composerElement}
        </div>
      </div>
    </section>
  );
}
