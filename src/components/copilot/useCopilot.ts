"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PivotRecommendation, SchemeEvaluation } from "@/lib/engine";
import { formatFactValue, getFactLabel, t, type Lang } from "@/lib/i18n";
import { fetchActiveSchemes } from "@/lib/schemes/client";
import type {
  FactKey,
  FactProvenanceMap,
  UserProfileFacts,
} from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  COPILOT_CAREGIVER_KEY,
  COPILOT_LANG_KEY,
  COPILOT_SESSION_KEY,
  countVerdictChanges,
  createMessageId,
  formatFactsSummaryList,
  shouldAcceptResponse,
  type CopilotMessage,
  type CopilotNextQuestion,
  type CopilotSessionPayload,
  type CopilotStarterChip,
  type CopilotStatus,
  type CopilotTurnPayload,
} from "./copilot-state";

type FailedAction =
  | { type: "message"; text: string; messageId: string }
  | { type: "chip"; fact: FactKey; value: unknown; label: string; messageId: string }
  | { type: "skip"; fact: FactKey }
  | { type: "edit"; fact: FactKey; value: unknown }
  | { type: "remove"; fact: FactKey }
  | { type: "preferences"; language?: Lang; caregiverMode?: boolean };

function readInitialLanguage(): Lang {
  try {
    const stored = window.localStorage.getItem(COPILOT_LANG_KEY);
    if (stored === "en" || stored === "hi" || stored === "mr") {
      return stored;
    }
    const profileRaw = window.localStorage.getItem("schemio-profile");
    if (profileRaw) {
      const parsed = JSON.parse(profileRaw) as { language?: string };
      if (
        parsed.language === "en" ||
        parsed.language === "hi" ||
        parsed.language === "mr"
      ) {
        return parsed.language;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return "en";
}

function readInitialCaregiverMode(): boolean {
  try {
    const stored = window.localStorage.getItem(COPILOT_CAREGIVER_KEY);
    if (stored === "true") return true;
    if (stored === "false") return false;
    const profileRaw = window.localStorage.getItem("schemio-profile");
    if (profileRaw) {
      const parsed = JSON.parse(profileRaw) as { role?: string };
      if (parsed.role === "caregiver") return true;
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

function persistSessionId(sessionId: string | null) {
  try {
    if (sessionId) {
      window.sessionStorage.setItem(COPILOT_SESSION_KEY, sessionId);
    } else {
      window.sessionStorage.removeItem(COPILOT_SESSION_KEY);
    }
  } catch {
    // Ignore blocked sessionStorage
  }
}

function readStoredSessionId(): string | null {
  try {
    return window.sessionStorage.getItem(COPILOT_SESSION_KEY);
  } catch {
    return null;
  }
}

export interface UseCopilotResult {
  sessionId: string | null;
  language: Lang;
  caregiverMode: boolean;
  messages: CopilotMessage[];
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  schemes: SchemeEvaluation[];
  schemeCatalog: SchemeRuleDocument[];
  schemesLoading: boolean;
  schemesError: string | null;
  pivots: PivotRecommendation[];
  starterChips: CopilotStarterChip[];
  nextQuestion: CopilotNextQuestion | null;
  readyForReview: boolean;
  status: CopilotStatus;
  error: string | null;
  unseenResultChanges: number;
  clearUnseenResultChanges: () => void;
  sendMessage: (text: string) => Promise<void>;
  answerChip: (fact: FactKey, value: unknown, label?: string) => Promise<void>;
  skipFact: (fact: FactKey) => Promise<void>;
  editFact: (fact: FactKey, value: unknown) => Promise<void>;
  removeFact: (fact: FactKey) => Promise<void>;
  setLanguage: (nextLang: Lang) => Promise<void>;
  setCaregiverMode: (enabled: boolean) => Promise<void>;
  retry: () => Promise<void>;
  reloadSchemes: () => Promise<void>;
  startNewSession: () => Promise<void>;
}

export function useCopilot(): UseCopilotResult {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [language, setLanguageState] = useState<Lang>("en");
  const [caregiverMode, setCaregiverModeState] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [facts, setFacts] = useState<UserProfileFacts>({});
  const [provenance, setProvenance] = useState<FactProvenanceMap>({});
  const [schemes, setSchemes] = useState<SchemeEvaluation[]>([]);
  const [schemeCatalog, setSchemeCatalog] = useState<SchemeRuleDocument[]>([]);
  const [schemesLoading, setSchemesLoading] = useState(true);
  const [schemesError, setSchemesError] = useState<string | null>(null);
  const [pivots, setPivots] = useState<PivotRecommendation[]>([]);
  const [starterChips, setStarterChips] = useState<CopilotStarterChip[]>([]);
  const [nextQuestion, setNextQuestion] = useState<CopilotNextQuestion | null>(
    null
  );
  const [readyForReview, setReadyForReview] = useState(false);
  const [status, setStatus] = useState<CopilotStatus>("booting");
  const [error, setError] = useState<string | null>(null);
  const [unseenResultChanges, setUnseenResultChanges] = useState(0);

  const bootedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const messageSeqRef = useRef(0);
  const lastFailedRef = useRef<FailedAction | null>(null);
  const langRef = useRef<Lang>("en");
  const caregiverRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const schemesRef = useRef<SchemeEvaluation[]>([]);

  langRef.current = language;
  caregiverRef.current = caregiverMode;
  sessionIdRef.current = sessionId;
  schemesRef.current = schemes;

  const nextId = (prefix: string) => {
    messageSeqRef.current += 1;
    return createMessageId(prefix, messageSeqRef.current);
  };

  const loadSchemeCatalog = useCallback(async (force = false) => {
    setSchemesLoading(true);
    setSchemesError(null);
    try {
      const docs = await fetchActiveSchemes({ force });
      setSchemeCatalog(docs);
    } catch {
      setSchemesError(t(langRef.current, "error.schemesLoad"));
    } finally {
      setSchemesLoading(false);
    }
  }, []);

  const createFreshSession = useCallback(
    async (initLang: Lang, initCaregiver: boolean) => {
      const seq = ++requestSeqRef.current;
      setStatus("booting");
      setError(null);
      try {
        const res = await fetch("/api/chat/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            language: initLang,
            caregiverMode: initCaregiver,
          }),
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotSessionPayload }
          | { ok: false; error?: { message?: string } }
          | null;

        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;

        if (!res.ok || !json || !json.ok) {
          throw new Error("session_create_failed");
        }

        const data = json.data;
        persistSessionId(data.sessionId);
        setSessionId(data.sessionId);
        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.seededFacts ?? {});
        setProvenance(data.provenance ?? {});
        setStarterChips(data.quickChips ?? []);
        setSchemes([]);
        setPivots([]);
        setNextQuestion(null);
        setReadyForReview(false);
        setUnseenResultChanges(0);
        setMessages([
          {
            id: nextId("assistant"),
            role: "assistant",
            content: data.initialPrompt,
            timestamp: new Date().toISOString(),
          },
        ]);
        setStatus("idle");
        lastFailedRef.current = null;
      } catch {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        setError(t(initLang, "error.sessionCreate"));
        setStatus("error");
      }
    },
    []
  );

  const resumeOrCreateSession = useCallback(
    async (initLang: Lang, initCaregiver: boolean) => {
      const existingId = readStoredSessionId();
      if (!existingId) {
        await createFreshSession(initLang, initCaregiver);
        return;
      }

      const seq = ++requestSeqRef.current;
      setStatus("booting");
      setError(null);
      try {
        const res = await fetch(
          `/api/chat/session?id=${encodeURIComponent(existingId)}`,
          { method: "GET", headers: { Accept: "application/json" } }
        );
        if (res.status === 404 || res.status === 401 || res.status === 403) {
          persistSessionId(null);
          await createFreshSession(initLang, initCaregiver);
          return;
        }
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotSessionPayload }
          | { ok: false }
          | null;

        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;

        if (!res.ok || !json || !json.ok) {
          await createFreshSession(initLang, initCaregiver);
          return;
        }

        const data = json.data;
        setSessionId(data.sessionId);
        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.facts ?? {});
        setProvenance(data.provenance ?? {});
        setStarterChips(data.quickChips ?? []);

        const snapshot = data.evaluationSnapshot;
        if (snapshot?.schemes) setSchemes(snapshot.schemes);
        if (snapshot?.pivots) setPivots(snapshot.pivots);
        setNextQuestion(snapshot?.nextQuestion ?? null);
        if (snapshot?.readyForReview !== undefined) {
          setReadyForReview(snapshot.readyForReview);
        }

        const restoredMessages: CopilotMessage[] = (data.messages ?? []).map(
          (m, idx) => ({
            id: `restored-${idx}-${m.timestamp}`,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp,
          })
        );
        setMessages(
          restoredMessages.length > 0
            ? restoredMessages
            : [
                {
                  id: nextId("assistant"),
                  role: "assistant",
                  content: data.initialPrompt,
                  timestamp: new Date().toISOString(),
                },
              ]
        );
        setStatus("idle");
      } catch {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        setError(t(initLang, "error.sessionCreate"));
        setStatus("error");
      }
    },
    [createFreshSession]
  );

  // Strict-mode-safe single bootstrap
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const initLang = readInitialLanguage();
    const initCaregiver = readInitialCaregiverMode();
    setLanguageState(initLang);
    setCaregiverModeState(initCaregiver);
    void loadSchemeCatalog(false);
    void resumeOrCreateSession(initLang, initCaregiver);
  }, [loadSchemeCatalog, resumeOrCreateSession]);

  const executeTurn = useCallback(
    async (
      body: Record<string, unknown>,
      options: {
        failedAction: FailedAction;
        optimisticMessageId?: string;
        appendAssistantReply: boolean;
        appendSystemNote?: (data: CopilotTurnPayload) => string | null;
      }
    ) => {
      const currentSessionId = sessionIdRef.current;
      if (!currentSessionId) return;

      const seq = ++requestSeqRef.current;
      setStatus("sending");
      setError(null);
      lastFailedRef.current = null;

      try {
        const res = await fetch("/api/chat/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: currentSessionId, ...body }),
        });

        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotTurnPayload }
          | { ok: false; error?: { code?: string; message?: string } }
          | null;

        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;

        if (res.status === 429) {
          throw new Error("rate_limited");
        }
        if (res.status === 404) {
          persistSessionId(null);
          await createFreshSession(langRef.current, caregiverRef.current);
          return;
        }
        if (!res.ok || !json || !json.ok) {
          throw new Error("turn_failed");
        }

        const data = json.data;
        const delta = countVerdictChanges(schemesRef.current, data.schemes);
        if (delta > 0) {
          setUnseenResultChanges((prev) => prev + delta);
        }

        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.mergedFacts);
        setProvenance(data.provenance);
        setSchemes(data.schemes);
        setPivots(data.pivots);
        setNextQuestion(data.nextQuestion ?? null);
        setReadyForReview(data.readyForReview);

        setMessages((prev) => {
          const next = options.optimisticMessageId
            ? prev.map((m) =>
                m.id === options.optimisticMessageId
                  ? { ...m, failed: false }
                  : m
              )
            : [...prev];

          const noteText = options.appendSystemNote?.(data);
          if (noteText) {
            next.push({
              id: nextId("system"),
              role: "system",
              content: noteText,
              timestamp: new Date().toISOString(),
            });
          }

          if (options.appendAssistantReply) {
            const assistantText = data.nextQuestion
              ? data.nextQuestion.prompt
              : t(data.language, "chat.reviewReady");
            next.push({
              id: nextId("assistant"),
              role: "assistant",
              content: assistantText,
              timestamp: new Date().toISOString(),
            });
          }

          return next;
        });

        setStatus("idle");
      } catch (err) {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        const isRateLimit =
          err instanceof Error && err.message === "rate_limited";
        setError(
          t(
            langRef.current,
            isRateLimit ? "error.rateLimited" : "error.turnFailed"
          )
        );
        lastFailedRef.current = options.failedAction;
        if (options.optimisticMessageId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === options.optimisticMessageId ? { ...m, failed: true } : m
            )
          );
        }
        setStatus("error");
      }
    },
    [createFreshSession]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || !sessionIdRef.current) return;

      const msgId = nextId("user");
      setMessages((prev) => [
        ...prev,
        {
          id: msgId,
          role: "user",
          content: text,
          timestamp: new Date().toISOString(),
        },
      ]);

      await executeTurn(
        { message: text },
        {
          failedAction: { type: "message", text, messageId: msgId },
          optimisticMessageId: msgId,
          appendAssistantReply: true,
          appendSystemNote: (data) => {
            if (data.extractionFailed) {
              return t(data.language, "chat.extractionWarning");
            }
            const summary = formatFactsSummaryList(
              data.language,
              data.appliedFacts ?? data.extractedFacts
            );
            const parts: string[] = [];
            if (summary) {
              parts.push(t(data.language, "chat.notedPrefix", { items: summary }));
            }
            if (data.needsConfirmation.length > 0) {
              const confirmList = data.needsConfirmation
                .map(
                  (item) =>
                    `${getFactLabel(data.language, item.fact)} ${formatFactValue(
                      data.language,
                      item.fact,
                      item.value
                    )}`
                )
                .join(", ");
              parts.push(
                t(data.language, "chat.needsConfirmationPrefix", {
                  items: confirmList,
                })
              );
            }
            return parts.length > 0 ? parts.join(" · ") : null;
          },
        }
      );
    },
    [executeTurn]
  );

  const answerChip = useCallback(
    async (fact: FactKey, value: unknown, label?: string) => {
      if (!sessionIdRef.current) return;
      const displayLabel =
        label ?? formatFactValue(langRef.current, fact, value);
      const msgId = nextId("user");
      setMessages((prev) => [
        ...prev,
        {
          id: msgId,
          role: "user",
          content: displayLabel,
          timestamp: new Date().toISOString(),
        },
      ]);

      await executeTurn(
        { directFactPatch: { [fact]: value } },
        {
          failedAction: {
            type: "chip",
            fact,
            value,
            label: displayLabel,
            messageId: msgId,
          },
          optimisticMessageId: msgId,
          appendAssistantReply: true,
          appendSystemNote: (data) =>
            t(data.language, "chat.notedPrefix", {
              items: `${getFactLabel(data.language, fact)} ${formatFactValue(
                data.language,
                fact,
                value
              )}`,
            }),
        }
      );
    },
    [executeTurn]
  );

  const skipFact = useCallback(
    async (fact: FactKey) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        { skipFact: fact },
        {
          failedAction: { type: "skip", fact },
          appendAssistantReply: true,
          appendSystemNote: (data) =>
            `${getFactLabel(data.language, fact)}: ${t(
              data.language,
              "chat.skippedNote"
            )}`,
        }
      );
    },
    [executeTurn]
  );

  const editFact = useCallback(
    async (fact: FactKey, value: unknown) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        { directFactPatch: { [fact]: value } },
        {
          failedAction: { type: "edit", fact, value },
          appendAssistantReply: false,
        }
      );
    },
    [executeTurn]
  );

  const removeFact = useCallback(
    async (fact: FactKey) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        { removeFacts: [fact] },
        {
          failedAction: { type: "remove", fact },
          appendAssistantReply: false,
        }
      );
    },
    [executeTurn]
  );

  const setLanguage = useCallback(
    async (nextLang: Lang) => {
      setLanguageState(nextLang);
      try {
        window.localStorage.setItem(COPILOT_LANG_KEY, nextLang);
        document.documentElement.lang = nextLang;
      } catch {
        // Ignore storage errors
      }
      if (!sessionIdRef.current) return;
      await executeTurn(
        { language: nextLang },
        {
          failedAction: { type: "preferences", language: nextLang },
          appendAssistantReply: false,
        }
      );
    },
    [executeTurn]
  );

  const setCaregiverMode = useCallback(
    async (enabled: boolean) => {
      setCaregiverModeState(enabled);
      try {
        window.localStorage.setItem(COPILOT_CAREGIVER_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
      if (!sessionIdRef.current) return;
      await executeTurn(
        { caregiverMode: enabled },
        {
          failedAction: { type: "preferences", caregiverMode: enabled },
          appendAssistantReply: false,
        }
      );
    },
    [executeTurn]
  );

  const retry = useCallback(async () => {
    const failed = lastFailedRef.current;
    if (!failed) {
      await createFreshSession(langRef.current, caregiverRef.current);
      return;
    }
    if (failed.type === "message") {
      await executeTurn(
        { message: failed.text },
        {
          failedAction: failed,
          optimisticMessageId: failed.messageId,
          appendAssistantReply: true,
        }
      );
    } else if (failed.type === "chip") {
      await executeTurn(
        { directFactPatch: { [failed.fact]: failed.value } },
        {
          failedAction: failed,
          optimisticMessageId: failed.messageId,
          appendAssistantReply: true,
        }
      );
    } else if (failed.type === "skip") {
      await skipFact(failed.fact);
    } else if (failed.type === "edit") {
      await editFact(failed.fact, failed.value);
    } else if (failed.type === "remove") {
      await removeFact(failed.fact);
    } else if (failed.type === "preferences") {
      await executeTurn(
        {
          ...(failed.language !== undefined ? { language: failed.language } : {}),
          ...(failed.caregiverMode !== undefined
            ? { caregiverMode: failed.caregiverMode }
            : {}),
        },
        { failedAction: failed, appendAssistantReply: false }
      );
    }
  }, [createFreshSession, editFact, executeTurn, removeFact, skipFact]);

  const startNewSession = useCallback(async () => {
    persistSessionId(null);
    await createFreshSession(langRef.current, caregiverRef.current);
  }, [createFreshSession]);

  const clearUnseenResultChanges = useCallback(() => {
    setUnseenResultChanges(0);
  }, []);

  return {
    sessionId,
    language,
    caregiverMode,
    messages,
    facts,
    provenance,
    schemes,
    schemeCatalog,
    schemesLoading,
    schemesError,
    pivots,
    starterChips,
    nextQuestion,
    readyForReview,
    status,
    error,
    unseenResultChanges,
    clearUnseenResultChanges,
    sendMessage,
    answerChip,
    skipFact,
    editFact,
    removeFact,
    setLanguage,
    setCaregiverMode,
    retry,
    reloadSchemes: () => loadSchemeCatalog(true),
    startNewSession,
  };
}
