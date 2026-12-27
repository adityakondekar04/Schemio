"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUpRight,
  AudioLines,
  Check,
  CheckCircle2,
  Copy,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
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
import { useSpeech } from "@/hooks/useSpeech";
import { useVoiceCall } from "@/hooks/useVoiceCall";
import type {
  CopilotWorkflowState,
  DocumentAvailability,
  SchemeChecklistSummary,
} from "@/lib/chat/workflow";
import type { SchemeEvaluation } from "@/lib/engine";
import { langToBcp47, t, type Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import type { SchemeGuide } from "@/lib/types/guides";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import { ContextualThinking } from "./ContextualThinking";
import type {
  CopilotMessage,
  CopilotNextQuestion,
  CopilotStarterChip,
  CopilotStatus,
} from "./copilot-state";
import { FormattedAssistantMessage } from "./FormattedAssistantMessage";
import { InlineApplicationGuide } from "./InlineApplicationGuide";
import { InlineDocumentChecklist } from "./InlineDocumentChecklist";
import { InlineSchemeCards } from "./InlineSchemeCards";
import { QuestionCard } from "./QuestionCard";
import { TraceStep } from "./TraceStep";
import { VoiceCallBar } from "./VoiceCallBar";

interface ChatPaneProps {
  sessionId: string | null;
  lang: Lang;
  messages: CopilotMessage[];
  facts: UserProfileFacts;
  schemes: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  workflow: CopilotWorkflowState;
  checklist: SchemeChecklistSummary | null;
  selectedSchemeGuide: SchemeGuide | null;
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
  onSelectScheme: (slug: string | null) => Promise<void>;
  onToggleDocumentAvailability: (
    docId: string,
    availability: DocumentAvailability
  ) => Promise<void>;
  onVerifyDocumentFile: (
    docId: string,
    file: File,
    consent: boolean
  ) => Promise<void>;
  onProceedToApplication: () => Promise<void>;
  onToggleApplicationStep: (
    schemeSlug: string,
    stepIndex: number,
    completed: boolean
  ) => Promise<void>;
  onSaveApplicationReference: (
    schemeSlug: string,
    referenceNumber: string,
    confirmed: boolean
  ) => Promise<void>;
  onRetry: () => Promise<void>;
  onInspectScheme: (slug: string) => void;
  onAnnounce: (message: string) => void;
}

export function ChatPane({
  sessionId: _sessionId,
  lang,
  messages,
  facts,
  schemes,
  catalog,
  workflow,
  checklist,
  selectedSchemeGuide,
  nextQuestion,
  starterChips,
  status,
  error,
  onSendMessage,
  onStopTurn,
  onAnswerChip,
  onSkipFact,
  onSelectScheme,
  onToggleDocumentAvailability,
  onVerifyDocumentFile,
  onProceedToApplication,
  onToggleApplicationStep,
  onSaveApplicationReference,
  onRetry,
  onInspectScheme,
  onAnnounce,
}: ChatPaneProps) {
  const reduced = !!useReducedMotion();
  const [composerValue, setComposerValue] = useState("");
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

  const voiceCall = useVoiceCall({
    lang,
    onUserUtterance: async (transcript) => {
      await onSendMessage(transcript, "quick");
    },
    onAnnounce,
  });
  const lastVoiceSpokenIdRef = useRef<string | null>(null);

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

  // Auto-speak new assistant reply during an active phone-call voice session
  useEffect(() => {
    if (!voiceCall.active || !hasConversation) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    if (!latestAssistant || latestAssistant.id === lastVoiceSpokenIdRef.current) {
      return;
    }
    lastVoiceSpokenIdRef.current = latestAssistant.id;
    lastSpokenIdRef.current = latestAssistant.id;
    void voiceCall.speakAiResponse(latestAssistant.content, lang);
  }, [messages, voiceCall.active, voiceCall.speakAiResponse, hasConversation, lang]);

  // Auto-speak new assistant reply when Read Aloud is enabled (outside live voice call)
  useEffect(() => {
    if (!readAloud || voiceCall.active || !hasConversation) return;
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
  }, [messages, readAloud, voiceCall.active, hasConversation, lang, speak]);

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
    const detailLevel: "quick" | "deep" =
      effort.id === "deep" ? "deep" : "quick";
    void onSendMessage(clean, detailLevel);
  };

  // Single unified voice button inside the bottom chat composer:
  // clicking it starts a real phone-call voice session right from the composer,
  // or ends the call if one is active.
  const voiceComposerButton = (
    <button
      type="button"
      onClick={() => {
        if (voiceCall.active) {
          voiceCall.endCall();
        } else {
          void voiceCall.startCall();
        }
      }}
      disabled={!voiceCall.supported || status === "booting"}
      aria-pressed={voiceCall.active}
      aria-label={
        voiceCall.active
          ? lang === "hi"
            ? "वॉइस कॉल बंद करें"
            : lang === "mr"
              ? "व्हॉइस कॉल बंद करा"
              : "End voice call"
          : lang === "hi"
            ? "वॉइस कॉल शुरू करें"
            : lang === "mr"
              ? "व्हॉइस कॉल सुरू करा"
              : "Start voice call"
      }
      title={
        voiceCall.active
          ? "End voice call"
          : "Start voice call (talk naturally)"
      }
      className={`schemio-btn inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.75rem] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        voiceCall.active
          ? "bg-[var(--color-text-error)] text-white hover:opacity-90"
          : "border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-heading)] hover:border-[var(--color-accent-solid)] hover:text-[var(--color-accent-solid)]"
      }`}
    >
      {voiceCall.active ? (
        <>
          <PhoneOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {lang === "hi" ? "बंद" : lang === "mr" ? "बंद" : "End"}
          </span>
        </>
      ) : (
        <>
          <AudioLines className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {lang === "hi" ? "बोलें" : lang === "mr" ? "बोला" : "Voice"}
          </span>
        </>
      )}
    </button>
  );

  const efforts: PromptEffort[] = [
    { id: "quick", label: t(lang, "chat.effortQuick"), color: "#758A59" },
    { id: "deep", label: t(lang, "chat.effortDeep"), color: "#55673F" },
  ];

  const composerElement = (
    <div className="w-full space-y-2">
      <AnimatePresence>
        {voiceCall.active && (
          <VoiceCallBar lang={lang} voice={voiceCall} isBusy={isBusy} />
        )}
      </AnimatePresence>

      {voiceCall.error && !voiceCall.active && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-3.5 py-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
        >
          {voiceCall.error}
        </p>
      )}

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
          </div>
        }
        endActions={voiceComposerButton}
        disabled={status === "booting"}
        inputProps={{
          "aria-label": t(lang, "chat.composerLabel"),
          name: "copilot-message",
        }}
        className="w-full"
      />
    </div>
  );

  const lastSchemeCardsMsgIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (
        messages[i]?.uiActions?.some((a) => a.type === "show_scheme_cards")
      ) {
        return i;
      }
    }
    return -1;
  }, [messages]);

  const lastChecklistMsgIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (
        messages[i]?.uiActions?.some(
          (a) => a.type === "show_document_checklist"
        )
      ) {
        return i;
      }
    }
    return -1;
  }, [messages]);

  const lastGuideMsgIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (
        messages[i]?.uiActions?.some((a) => a.type === "show_application_guide")
      ) {
        return i;
      }
    }
    return -1;
  }, [messages]);

  const selectedSchemeDoc = workflow.selectedSchemeSlug
    ? catalogMap.get(workflow.selectedSchemeSlug) ?? null
    : null;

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

          {/* Inline centered PromptBox (voice call triggers directly from composer button) */}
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
        className="schemio-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain focus:outline-none"
      >
        <div className="mx-auto max-w-[660px] space-y-7 px-4 pb-10 pt-8 sm:px-6">
          {status === "booting" && messages.length === 0 && (
            <div className="space-y-3 pt-4" aria-hidden="true">
              <div className="h-4 w-2/3 animate-pulse rounded-md bg-[var(--color-bg-surface-hover)]" />
              <div className="h-4 w-1/2 animate-pulse rounded-md bg-[var(--color-bg-surface-hover)]" />
            </div>
          )}

          {messages.map((msg, msgIndex) => {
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
                <motion.div
                  key={msg.id}
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="flex flex-col items-end"
                >
                  <div
                    className={`max-w-[82%] rounded-[20px] rounded-ee-[6px] px-4 py-2.5 text-[0.9375rem] leading-[1.55] break-words ${
                      msg.failed
                        ? "border border-[var(--color-text-error)]/35 bg-[var(--color-text-error)]/10 text-[var(--color-text-heading)]"
                        : "bg-[var(--color-bg-elevated)] text-[var(--color-text-heading)] shadow-[var(--shadow-dash-surface)]"
                    }`}
                  >
                    {msg.content}
                  </div>
                </motion.div>
              );
            }

            const isThisSpeaking = isSpeaking && speakingMessageId === msg.id;
            const isCopied = copiedId === msg.id;

            return (
              <motion.article
                key={msg.id}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                className="group min-w-0"
              >
                <div className="min-w-0">
                  {/* Subtle editorial AI header */}
                  <div className="mb-1.5 flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--color-accent-solid)]/12 text-[var(--color-accent-solid)]"
                    >
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.85} />
                    </span>
                    <span className="text-[0.75rem] font-semibold tracking-[-0.01em] text-[var(--color-text-heading)]">
                      Schemio AI
                    </span>
                    {msg.trace && (
                      <div className="ms-1">
                        <TraceStep lang={lang} trace={msg.trace} />
                      </div>
                    )}
                  </div>

                  <div className="ps-8">
                    <FormattedAssistantMessage content={msg.content} />

                    {/* Structured inline UI components — deduplicated so schemes/checklists/guides never repeat across turns */}
                    {msg.uiActions?.map((action, actionIdx) => {
                      if (
                        action.type === "show_scheme_cards" &&
                        msgIndex === lastSchemeCardsMsgIndex
                      ) {
                        return (
                          <InlineSchemeCards
                            key={`${msg.id}-schemes-${actionIdx}`}
                            lang={lang}
                            eligibleSlugs={action.eligibleSlugs}
                            nearMatchSlugs={action.nearMatchSlugs}
                            selectedSchemeSlug={workflow.selectedSchemeSlug}
                            evaluations={schemes}
                            catalog={catalog}
                            busy={isBusy}
                            onSelectScheme={(slug) => void onSelectScheme(slug)}
                          />
                        );
                      }
                      if (action.type === "ask_document_clarification") {
                        return (
                          <div
                            key={`${msg.id}-clarify-${actionIdx}`}
                            className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2.5"
                          >
                            <span className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                              {action.docName}:
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void onToggleDocumentAvailability(
                                  action.docId,
                                  "available"
                                )
                              }
                              className="schemio-btn inline-flex min-h-8 cursor-pointer items-center rounded-full bg-[var(--color-accent-solid)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)]"
                            >
                              Mark as available
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void onToggleDocumentAvailability(
                                  action.docId,
                                  "missing"
                                )
                              }
                              className="schemio-btn inline-flex min-h-8 cursor-pointer items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
                            >
                              Confirm later / Missing
                            </button>
                          </div>
                        );
                      }
                      if (
                        action.type === "show_document_checklist" &&
                        msgIndex === lastChecklistMsgIndex &&
                        checklist &&
                        checklist.schemeSlug === action.schemeSlug
                      ) {
                        return (
                          <InlineDocumentChecklist
                            key={`${msg.id}-checklist-${actionIdx}`}
                            lang={lang}
                            checklist={checklist}
                            busy={isBusy}
                            onToggleAvailability={(docId, nextAvail) =>
                              void onToggleDocumentAvailability(docId, nextAvail)
                            }
                            onAskHowToObtain={(docName) =>
                              void onSendMessage(
                                `How do I get ${docName}?`,
                                "quick"
                              )
                            }
                            onUploadVerify={onVerifyDocumentFile}
                            onProceedToApplication={
                              workflow.phase !== "application_guidance"
                                ? () => void onProceedToApplication()
                                : undefined
                            }
                          />
                        );
                      }
                      if (
                        action.type === "show_application_guide" &&
                        msgIndex === lastGuideMsgIndex &&
                        selectedSchemeDoc &&
                        selectedSchemeGuide &&
                        selectedSchemeDoc.slug === action.schemeSlug
                      ) {
                        return (
                          <InlineApplicationGuide
                            key={`${msg.id}-guide-${actionIdx}`}
                            lang={lang}
                            scheme={selectedSchemeDoc}
                            guide={selectedSchemeGuide}
                            progress={
                              workflow.applicationProgressByScheme[
                                selectedSchemeDoc.slug
                              ]
                            }
                            busy={isBusy}
                            onToggleStep={(slug, stepIndex, completed) =>
                              void onToggleApplicationStep(
                                slug,
                                stepIndex,
                                completed
                              )
                            }
                            onSaveReference={(slug, refNum, confirmed) =>
                              void onSaveApplicationReference(
                                slug,
                                refNum,
                                confirmed
                              )
                            }
                          />
                        );
                      }
                      return null;
                    })}

                    {/* Compact scheme quick-jump pills ONLY on the latest message when full scheme cards aren't shown */}
                    {msgIndex === messages.length - 1 &&
                      lastSchemeCardsMsgIndex !== msgIndex &&
                      workflow.phase === "discovery" &&
                      msg.eligibleSlugs &&
                      msg.eligibleSlugs.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {msg.eligibleSlugs.slice(0, 3).map((slug) => {
                          const doc = catalogMap.get(slug);
                          const name = doc ? getLocalizedSchemeName(doc, lang) : slug;
                          return (
                            <button
                              key={slug}
                              type="button"
                              onClick={() => onInspectScheme(slug)}
                              className="schemio-btn inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--color-badge-eligible-bg)] px-2.5 text-[0.75rem] font-medium text-[var(--color-badge-eligible-text)] transition-colors hover:brightness-105"
                            >
                              <CheckCircle2
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="max-w-[220px] truncate">{name}</span>
                              <ArrowUpRight
                                className="h-3 w-3 shrink-0 opacity-75"
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Whisper-quiet hover-reveal message toolbar */}
                    <div className="mt-1.5 -ms-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-70">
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
                        className={`schemio-btn inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors ${
                          isThisSpeaking
                            ? "bg-[var(--color-accent-solid)]/14 text-[var(--color-accent-solid)] opacity-100"
                            : "text-[var(--color-text-placeholder)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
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
                        className="schemio-btn inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--color-text-placeholder)] transition-colors hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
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

                      <span
                        title={t(lang, "chat.groundedBadge")}
                        className="ms-1 inline-flex h-6 items-center gap-1 text-[0.6875rem] text-[var(--color-text-placeholder)]"
                      >
                        <ShieldCheck className="h-3 w-3 opacity-75" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}

          {/* Fallback active checklist/guide on session restore when message history didn't carry uiActions */}
          {lastChecklistMsgIndex === -1 && checklist && (
            <InlineDocumentChecklist
              lang={lang}
              checklist={checklist}
              busy={isBusy}
              onToggleAvailability={(docId, nextAvail) =>
                void onToggleDocumentAvailability(docId, nextAvail)
              }
              onAskHowToObtain={(docName) =>
                void onSendMessage(`How do I get ${docName}?`, "quick")
              }
              onUploadVerify={onVerifyDocumentFile}
              onProceedToApplication={
                workflow.phase !== "application_guidance"
                  ? () => void onProceedToApplication()
                  : undefined
              }
            />
          )}

          {lastGuideMsgIndex === -1 &&
            selectedSchemeDoc &&
            selectedSchemeGuide &&
            (workflow.phase === "application_guidance" ||
              checklist?.allRequiredAvailable) && (
              <InlineApplicationGuide
                lang={lang}
                scheme={selectedSchemeDoc}
                guide={selectedSchemeGuide}
                progress={
                  workflow.applicationProgressByScheme[selectedSchemeDoc.slug]
                }
                busy={isBusy}
                onToggleStep={(slug, stepIndex, completed) =>
                  void onToggleApplicationStep(slug, stepIndex, completed)
                }
                onSaveReference={(slug, refNum, confirmed) =>
                  void onSaveApplicationReference(slug, refNum, confirmed)
                }
              />
            )}

          {status === "sending" && (
            <ContextualThinking lang={lang} phase={workflow.phase} />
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

          {composerElement}
        </div>
      </div>
    </section>
  );
}
