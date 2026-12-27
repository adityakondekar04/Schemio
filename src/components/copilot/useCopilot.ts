"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createEmptyWorkflowState,
  type CopilotWorkflowState,
  type DocumentAvailability,
  type SchemeChecklistSummary,
} from "@/lib/chat/workflow";
import type { PivotRecommendation, SchemeEvaluation } from "@/lib/engine";
import { formatFactValue, getFactLabel, t, type Lang } from "@/lib/i18n";
import { fetchActiveSchemes } from "@/lib/schemes/client";
import type {
  FactKey,
  FactProvenanceMap,
  UserProfileFacts,
} from "@/lib/types/facts";
import type { SchemeGuide } from "@/lib/types/guides";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  COPILOT_CAREGIVER_KEY,
  COPILOT_LANG_KEY,
  COPILOT_SESSION_KEY,
  countVerdictChanges,
  createMessageId,
  formatFactsSummaryList,
  formatRestoredMessageContent,
  shouldAcceptResponse,
  type CopilotHistoryItem,
  type CopilotMessage,
  type CopilotMessageTrace,
  type CopilotNextQuestion,
  type CopilotSessionPayload,
  type CopilotStarterChip,
  type CopilotStatus,
  type CopilotTurnPayload,
} from "./copilot-state";
import { consumeHeroHandoff, type HeroHandoffPayload } from "./HeroHandoff";

type FailedAction =
  | { type: "message"; text: string; messageId: string; detailLevel?: "quick" | "deep" }
  | { type: "chip"; fact: FactKey; value: unknown; label: string; messageId: string }
  | { type: "skip"; fact: FactKey }
  | { type: "edit"; fact: FactKey; value: unknown }
  | { type: "remove"; fact: FactKey }
  | { type: "preferences"; language?: Lang; caregiverMode?: boolean }
  | { type: "selectScheme"; slug: string | null }
  | { type: "docUpdate"; docId: string; availability: DocumentAvailability };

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
  workflow: CopilotWorkflowState;
  checklist: SchemeChecklistSummary | null;
  selectedSchemeGuide: SchemeGuide | null;
  status: CopilotStatus;
  error: string | null;
  unseenResultChanges: number;
  clearUnseenResultChanges: () => void;
  history: CopilotHistoryItem[];
  historyAuthenticated: boolean;
  historyLoading: boolean;
  refreshHistory: () => Promise<void>;
  loadSessionById: (id: string) => Promise<void>;
  deleteSessionById: (id: string) => Promise<void>;
  sendMessage: (text: string, detailLevel?: "quick" | "deep") => Promise<void>;
  stopTurn: () => void;
  answerChip: (fact: FactKey, value: unknown, label?: string) => Promise<void>;
  skipFact: (fact: FactKey) => Promise<void>;
  editFact: (fact: FactKey, value: unknown) => Promise<void>;
  removeFact: (fact: FactKey) => Promise<void>;
  selectScheme: (slug: string | null) => Promise<void>;
  toggleDocumentAvailability: (
    docId: string,
    availability: DocumentAvailability
  ) => Promise<void>;
  verifyDocumentFile: (
    docId: string,
    file: File,
    consent: boolean
  ) => Promise<void>;
  proceedToApplication: () => Promise<void>;
  toggleApplicationStep: (
    schemeSlug: string,
    stepIndex: number,
    completed: boolean
  ) => Promise<void>;
  saveApplicationReference: (
    schemeSlug: string,
    referenceNumber: string,
    confirmed: boolean
  ) => Promise<void>;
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
  const [workflow, setWorkflow] = useState<CopilotWorkflowState>(() =>
    createEmptyWorkflowState()
  );
  const [checklist, setChecklist] = useState<SchemeChecklistSummary | null>(
    null
  );
  const [selectedSchemeGuide, setSelectedSchemeGuide] =
    useState<SchemeGuide | null>(null);
  const [status, setStatus] = useState<CopilotStatus>("booting");
  const [error, setError] = useState<string | null>(null);
  const [unseenResultChanges, setUnseenResultChanges] = useState(0);
  const [history, setHistory] = useState<CopilotHistoryItem[]>([]);
  const [historyAuthenticated, setHistoryAuthenticated] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);

  const bootedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const messageSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastFailedRef = useRef<FailedAction | null>(null);
  const langRef = useRef<Lang>("en");
  const caregiverRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const schemesRef = useRef<SchemeEvaluation[]>([]);
  const deletingIdsRef = useRef<Set<string>>(new Set());

  langRef.current = language;
  caregiverRef.current = caregiverMode;
  sessionIdRef.current = sessionId;
  schemesRef.current = schemes;

  const nextId = (prefix: string) => {
    messageSeqRef.current += 1;
    return createMessageId(prefix, messageSeqRef.current);
  };

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/chat/history", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              authenticated?: boolean;
              sessions?: CopilotHistoryItem[];
            };
          }
        | null;
      if (json?.ok) {
        setHistoryAuthenticated(Boolean(json.data.authenticated));
        setHistory(Array.isArray(json.data.sessions) ? json.data.sessions : []);
      }
    } catch {
      // Non-fatal; history rail stays quiet on offline error
    } finally {
      setHistoryLoading(false);
    }
  }, []);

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
    async (initLang: Lang, initCaregiver: boolean): Promise<string | null> => {
      abortControllerRef.current?.abort();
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

        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return null;

        if (!res.ok || !json || !json.ok) {
          throw new Error("session_create_failed");
        }

        const data = json.data;
        persistSessionId(data.sessionId);
        sessionIdRef.current = data.sessionId;
        setSessionId(data.sessionId);
        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.seededFacts ?? {});
        setProvenance(data.provenance ?? {});
        setStarterChips(data.quickChips ?? []);
        const snap = data.evaluationSnapshot;
        setSchemes(snap?.schemes ?? []);
        setPivots(snap?.pivots ?? []);
        setNextQuestion(snap?.nextQuestion ?? null);
        setReadyForReview(Boolean(snap?.readyForReview));
        setWorkflow(data.workflow ?? snap?.workflow ?? createEmptyWorkflowState());
        setChecklist(data.checklist ?? null);
        setSelectedSchemeGuide(data.selectedSchemeGuide ?? null);
        setUnseenResultChanges(0);
        setMessages([]);
        setStatus("idle");
        lastFailedRef.current = null;
        void refreshHistory();
        return data.sessionId;
      } catch {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return null;
        setError(t(initLang, "error.sessionCreate"));
        setStatus("error");
        return null;
      }
    },
    [refreshHistory]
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
        setWorkflow(data.workflow ?? snapshot?.workflow ?? createEmptyWorkflowState());
        setChecklist(data.checklist ?? null);
        setSelectedSchemeGuide(data.selectedSchemeGuide ?? null);

        const restoredMessages: CopilotMessage[] = (data.messages ?? []).map(
          (m, idx) => ({
            id: `restored-${idx}-${m.timestamp}`,
            role: m.role,
            content:
              m.role === "user"
                ? formatRestoredMessageContent(data.language, m.content)
                : m.content,
            timestamp: m.timestamp,
            ...(m.uiActions ? { uiActions: m.uiActions } : {}),
          })
        );
        setMessages(restoredMessages);
        setStatus("idle");
      } catch {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        setError(t(initLang, "error.sessionCreate"));
        setStatus("error");
      }
    },
    [createFreshSession, refreshHistory]
  );

  const loadSessionById = useCallback(
    async (targetId: string) => {
      if (!targetId) return;
      abortControllerRef.current?.abort();
      const seq = ++requestSeqRef.current;
      setError(null);
      setStatus("booting");
      try {
        const res = await fetch(
          `/api/chat/session?id=${encodeURIComponent(targetId)}`,
          { method: "GET", headers: { Accept: "application/json" } }
        );
        if (!res.ok) {
          throw new Error("session_load_failed");
        }
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotSessionPayload }
          | { ok: false }
          | null;

        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        if (!json || !json.ok) throw new Error("session_load_failed");

        const data = json.data;
        persistSessionId(data.sessionId);
        setSessionId(data.sessionId);
        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.facts ?? {});
        setProvenance(data.provenance ?? {});
        setStarterChips(data.quickChips ?? []);
        setUnseenResultChanges(0);

        const snapshot = data.evaluationSnapshot;
        setSchemes(snapshot?.schemes ?? []);
        setPivots(snapshot?.pivots ?? []);
        setNextQuestion(snapshot?.nextQuestion ?? null);
        setReadyForReview(Boolean(snapshot?.readyForReview));
        setWorkflow(data.workflow ?? snapshot?.workflow ?? createEmptyWorkflowState());
        setChecklist(data.checklist ?? null);
        setSelectedSchemeGuide(data.selectedSchemeGuide ?? null);

        const restoredMessages: CopilotMessage[] = (data.messages ?? []).map(
          (m, idx) => ({
            id: `restored-${data.sessionId}-${idx}-${m.timestamp}`,
            role: m.role,
            content:
              m.role === "user"
                ? formatRestoredMessageContent(data.language, m.content)
                : m.content,
            timestamp: m.timestamp,
            ...(m.uiActions ? { uiActions: m.uiActions } : {}),
          })
        );
        setMessages(restoredMessages);
        setStatus("idle");
      } catch {
        if (!shouldAcceptResponse(seq, requestSeqRef.current)) return;
        setError(t(langRef.current, "error.sessionCreate"));
        setStatus("error");
      }
    },
    []
  );

  const deleteSessionById = useCallback(
    async (targetId: string) => {
      // Deduplicate rapid double-clicks on the same row
      if (deletingIdsRef.current.has(targetId)) return;
      deletingIdsRef.current.add(targetId);

      // Snapshot previous history for clean rollback on failure
      let removedItem: CopilotHistoryItem | undefined;
      let removedIndex = -1;
      setHistory((prev) => {
        removedIndex = prev.findIndex((item) => item.id === targetId);
        if (removedIndex === -1) return prev;
        removedItem = prev[removedIndex];
        return prev.filter((item) => item.id !== targetId);
      });

      const wasActive = sessionIdRef.current === targetId;
      if (wasActive) {
        // Cancel any in-flight load/turn for this session and clear UI immediately
        abortControllerRef.current?.abort();
        requestSeqRef.current += 1;
        sessionIdRef.current = null;
        persistSessionId(null);
        setSessionId(null);
        setMessages([]);
        setFacts({});
        setProvenance({});
        setSchemes([]);
        setPivots([]);
        setNextQuestion(null);
        setReadyForReview(false);
        setUnseenResultChanges(0);
        setError(null);
        setStatus("idle");
      }

      try {
        const res = await fetch(
          `/api/chat/history?id=${encodeURIComponent(targetId)}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          throw new Error(`DELETE failed (${res.status})`);
        }
        if (wasActive) {
          // Prepare a fresh backend session quietly without blocking the UI
          void createFreshSession(langRef.current, caregiverRef.current);
        }
      } catch {
        // Roll back the row if deletion genuinely failed on the server
        if (removedItem) {
          const itemToRestore = removedItem;
          setHistory((prev) => {
            if (prev.some((item) => item.id === itemToRestore.id)) return prev;
            const copy = [...prev];
            copy.splice(
              removedIndex >= 0 && removedIndex <= copy.length
                ? removedIndex
                : 0,
              0,
              itemToRestore
            );
            return copy;
          });
        }
        setError(t(langRef.current, "error.sessionCreate"));
      } finally {
        deletingIdsRef.current.delete(targetId);
      }
    },
    [createFreshSession]
  );

  const bootstrapFromHeroHandoff = useCallback(
    async (handoff: HeroHandoffPayload, initCaregiver: boolean) => {
      abortControllerRef.current?.abort();
      persistSessionId(null);

      // Show the user's homepage prompt immediately on frame 1 with zero flash
      // of the previous session or the welcome screen.
      const msgId = nextId("user");
      setLanguageState(handoff.language);
      setCaregiverModeState(initCaregiver);
      setFacts({});
      setProvenance({});
      setSchemes([]);
      setPivots([]);
      setNextQuestion(null);
      setReadyForReview(false);
      setUnseenResultChanges(0);
      setError(null);
      setMessages([
        {
          id: msgId,
          role: "user",
          content: handoff.text,
          timestamp: new Date().toISOString(),
        },
      ]);
      setStatus("sending");

      const createSeq = ++requestSeqRef.current;
      let newSessionId: string;
      try {
        const res = await fetch("/api/chat/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            language: handoff.language,
            caregiverMode: initCaregiver,
          }),
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotSessionPayload }
          | { ok: false }
          | null;

        if (!shouldAcceptResponse(createSeq, requestSeqRef.current)) return;
        if (!res.ok || !json || !json.ok) {
          throw new Error("session_create_failed");
        }

        const data = json.data;
        newSessionId = data.sessionId;
        persistSessionId(newSessionId);
        sessionIdRef.current = newSessionId;
        setSessionId(newSessionId);
        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.seededFacts ?? {});
        setProvenance(data.provenance ?? {});
        setStarterChips(data.quickChips ?? []);
        if (data.evaluationSnapshot?.schemes) {
          setSchemes(data.evaluationSnapshot.schemes);
        }
        if (data.evaluationSnapshot?.pivots) {
          setPivots(data.evaluationSnapshot.pivots);
        }
      } catch {
        if (!shouldAcceptResponse(createSeq, requestSeqRef.current)) return;
        setError(t(handoff.language, "error.sessionCreate"));
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, failed: true } : m))
        );
        lastFailedRef.current = {
          type: "message",
          text: handoff.text,
          messageId: msgId,
          detailLevel: handoff.detailLevel,
        };
        setStatus("error");
        return;
      }

      // Immediately run Turn 1 inside the brand-new session
      const turnSeq = ++requestSeqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      try {
        const res = await fetch("/api/chat/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: newSessionId,
            message: handoff.text,
            detailLevel: handoff.detailLevel,
          }),
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: CopilotTurnPayload }
          | { ok: false }
          | null;

        if (!shouldAcceptResponse(turnSeq, requestSeqRef.current)) return;
        if (!res.ok || !json || !json.ok) {
          throw new Error(res.status === 429 ? "rate_limited" : "turn_failed");
        }

        const data = json.data;
        const delta = countVerdictChanges(schemesRef.current, data.schemes);
        if (delta > 0) setUnseenResultChanges((prev) => prev + delta);

        setLanguageState(data.language);
        setCaregiverModeState(data.caregiverMode);
        setFacts(data.mergedFacts);
        setProvenance(data.provenance);
        setSchemes(data.schemes);
        setPivots(data.pivots);
        setNextQuestion(data.nextQuestion ?? null);
        setReadyForReview(data.readyForReview);
        if (data.workflow) setWorkflow(data.workflow);
        setChecklist(data.checklist ?? null);
        setSelectedSchemeGuide(data.selectedSchemeGuide ?? null);

        const applied = data.appliedFacts ?? data.extractedFacts;
        const factCount = Object.keys(applied).filter(
          (k) => (applied as Record<string, unknown>)[k] !== undefined
        ).length;
        const eligibleCount = data.schemes.filter(
          (s) => s.verdict === "ELIGIBLE"
        ).length;
        const needsConfirmation = data.needsConfirmation.map(
          (item) =>
            `${getFactLabel(data.language, item.fact)} ${formatFactValue(
              data.language,
              item.fact,
              item.value
            )}`
        );
        const assistantText =
          data.assistantReply?.trim() ||
          (data.nextQuestion
            ? data.nextQuestion.prompt
            : t(data.language, "chat.reviewReady"));

        setMessages((prev) => [
          ...prev.map((m) => (m.id === msgId ? { ...m, failed: false } : m)),
          {
            id: nextId("assistant"),
            role: "assistant",
            content: assistantText,
            timestamp: new Date().toISOString(),
            trace: {
              extractedSummary: formatFactsSummaryList(data.language, applied),
              factCount,
              eligibleCount,
              totalSchemes: data.schemes.length,
              ...(needsConfirmation.length > 0 ? { needsConfirmation } : {}),
              ...(data.extractionFailed ? { extractionFailed: true } : {}),
            },
            ...(data.uiActions && data.uiActions.length > 0
              ? { uiActions: data.uiActions }
              : {}),
            replyMode: data.replyMode,
          },
        ]);
        setStatus("idle");
        void refreshHistory();
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          setStatus("idle");
          return;
        }
        if (!shouldAcceptResponse(turnSeq, requestSeqRef.current)) return;
        const isRateLimit =
          err instanceof Error && err.message === "rate_limited";
        setError(
          t(
            handoff.language,
            isRateLimit ? "error.rateLimited" : "error.turnFailed"
          )
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, failed: true } : m))
        );
        lastFailedRef.current = {
          type: "message",
          text: handoff.text,
          messageId: msgId,
          detailLevel: handoff.detailLevel,
        };
        setStatus("error");
      }
    },
    [refreshHistory]
  );

  // Strict-mode-safe single bootstrap:
  // If arriving from the homepage with a fresh prompt, ALWAYS spin up a new session.
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const initLang = readInitialLanguage();
    const initCaregiver = readInitialCaregiverMode();
    const handoff = consumeHeroHandoff();

    void loadSchemeCatalog(false);
    void refreshHistory();

    if (handoff) {
      try {
        window.localStorage.setItem(COPILOT_LANG_KEY, handoff.language);
      } catch {
        // Ignore storage errors
      }
      void bootstrapFromHeroHandoff(handoff, initCaregiver);
    } else {
      setLanguageState(initLang);
      setCaregiverModeState(initCaregiver);
      void resumeOrCreateSession(initLang, initCaregiver);
    }
  }, [
    bootstrapFromHeroHandoff,
    loadSchemeCatalog,
    refreshHistory,
    resumeOrCreateSession,
  ]);

  const executeTurn = useCallback(
    async (
      body: Record<string, unknown>,
      options: {
        failedAction: FailedAction;
        optimisticMessageId?: string;
        appendAssistantReply: boolean;
        buildTrace?: (data: CopilotTurnPayload) => CopilotMessageTrace | undefined;
      }
    ) => {
      const currentSessionId = sessionIdRef.current;
      if (!currentSessionId) return;

      const seq = ++requestSeqRef.current;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStatus("sending");
      setError(null);
      lastFailedRef.current = null;

      try {
        const res = await fetch("/api/chat/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: currentSessionId, ...body }),
          signal: controller.signal,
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
        if (data.workflow) setWorkflow(data.workflow);
        if (data.checklist !== undefined) setChecklist(data.checklist ?? null);
        if (data.selectedSchemeGuide !== undefined) {
          setSelectedSchemeGuide(data.selectedSchemeGuide ?? null);
        }

        setMessages((prev) => {
          const next = options.optimisticMessageId
            ? prev.map((m) =>
                m.id === options.optimisticMessageId
                  ? { ...m, failed: false }
                  : m
              )
            : [...prev];

          if (options.appendAssistantReply) {
            const assistantText =
              data.assistantReply?.trim() ||
              (data.nextQuestion
                ? data.nextQuestion.prompt
                : t(data.language, "chat.reviewReady"));
            const trace = options.buildTrace?.(data);
            const eligibleSlugs = data.schemes
              .filter((s) => s.verdict === "ELIGIBLE")
              .map((s) => s.slug);
            next.push({
              id: nextId("assistant"),
              role: "assistant",
              content: assistantText,
              timestamp: new Date().toISOString(),
              ...(trace ? { trace } : {}),
              ...(eligibleSlugs.length > 0 ? { eligibleSlugs } : {}),
              ...(data.uiActions && data.uiActions.length > 0
                ? { uiActions: data.uiActions }
                : {}),
              replyMode: data.replyMode,
            });
          }

          return next;
        });

        setStatus("idle");
        void refreshHistory();
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          if (shouldAcceptResponse(seq, requestSeqRef.current)) {
            setStatus("idle");
          }
          return;
        }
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
    [createFreshSession, refreshHistory]
  );

  const sendMessage = useCallback(
    async (rawText: string, detailLevel: "quick" | "deep" = "quick") => {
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
        { message: text, detailLevel },
        {
          failedAction: { type: "message", text, messageId: msgId, detailLevel },
          optimisticMessageId: msgId,
          appendAssistantReply: true,
          buildTrace: (data) => {
            const applied = data.appliedFacts ?? data.extractedFacts;
            const factCount = Object.keys(applied).filter(
              (k) => (applied as Record<string, unknown>)[k] !== undefined
            ).length;
            const eligibleCount = data.schemes.filter(
              (s) => s.verdict === "ELIGIBLE"
            ).length;
            const extractedSummary = formatFactsSummaryList(
              data.language,
              applied
            );
            const needsConfirmation = data.needsConfirmation.map(
              (item) =>
                `${getFactLabel(data.language, item.fact)} ${formatFactValue(
                  data.language,
                  item.fact,
                  item.value
                )}`
            );
            return {
              extractedSummary,
              factCount,
              eligibleCount,
              totalSchemes: data.schemes.length,
              ...(needsConfirmation.length > 0 ? { needsConfirmation } : {}),
              ...(data.extractionFailed ? { extractionFailed: true } : {}),
            };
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
        { directFactPatch: { [fact]: value }, chipLabel: displayLabel },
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
          buildTrace: (data) => {
            const eligibleCount = data.schemes.filter(
              (s) => s.verdict === "ELIGIBLE"
            ).length;
            return {
              extractedSummary: `${getFactLabel(data.language, fact)} ${formatFactValue(
                data.language,
                fact,
                value
              )}`,
              factCount: 1,
              eligibleCount,
              totalSchemes: data.schemes.length,
            };
          },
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
          buildTrace: (data) => ({
            extractedSummary: `${getFactLabel(data.language, fact)}: ${t(
              data.language,
              "chat.skippedNote"
            )}`,
            factCount: 0,
            eligibleCount: data.schemes.filter((s) => s.verdict === "ELIGIBLE")
              .length,
            totalSchemes: data.schemes.length,
          }),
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

  const selectScheme = useCallback(
    async (slug: string | null) => {
      if (!sessionIdRef.current) return;
      if (slug) {
        const doc = schemeCatalog.find((s) => s.slug === slug);
        const msgId = nextId("user");
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: "user",
            content: doc
              ? `Prepare documents for ${doc.name}`
              : `Select scheme ${slug}`,
            timestamp: new Date().toISOString(),
          },
        ]);
        await executeTurn(
          { selectSchemeSlug: slug, workflowPhase: "document_collection" },
          {
            failedAction: { type: "selectScheme", slug },
            optimisticMessageId: msgId,
            appendAssistantReply: true,
          }
        );
      } else {
        await executeTurn(
          { selectSchemeSlug: null, workflowPhase: "discovery" },
          {
            failedAction: { type: "selectScheme", slug: null },
            appendAssistantReply: false,
          }
        );
      }
    },
    [executeTurn, schemeCatalog]
  );

  const toggleDocumentAvailability = useCallback(
    async (docId: string, availability: DocumentAvailability) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        { documentUpdates: [{ docId, availability }] },
        {
          failedAction: { type: "docUpdate", docId, availability },
          appendAssistantReply: true,
        }
      );
    },
    [executeTurn]
  );

  const verifyDocumentFile = useCallback(
    async (docId: string, file: File, consent: boolean) => {
      const currentSessionId = sessionIdRef.current;
      if (!currentSessionId) {
        throw new Error("Session is not ready yet.");
      }
      const form = new FormData();
      form.append("sessionId", currentSessionId);
      form.append("docId", docId);
      form.append("consent", consent ? "true" : "false");
      form.append("file", file);

      const res = await fetch("/api/chat/document/verify", {
        method: "POST",
        body: form,
      });
      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              docId: string;
              docName: string;
              verification: string;
              verificationNote: string;
              workflow: CopilotWorkflowState;
              checklist?: SchemeChecklistSummary;
            };
          }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        throw new Error(
          (json && !json.ok ? json.error?.message : undefined) ??
            "Could not verify document."
        );
      }

      setWorkflow(json.data.workflow);
      if (json.data.checklist) {
        setChecklist(json.data.checklist);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: nextId("assistant"),
          role: "assistant",
          content:
            json.data.verification === "verified"
              ? `${json.data.docName} passed format verification: ${json.data.verificationNote}`
              : `${json.data.docName} could not be verified: ${json.data.verificationNote}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    },
    []
  );

  const proceedToApplication = useCallback(async () => {
    if (!sessionIdRef.current || !workflow.selectedSchemeSlug) return;
    await executeTurn(
      {
        selectSchemeSlug: workflow.selectedSchemeSlug,
        workflowPhase: "application_guidance",
      },
      {
        failedAction: {
          type: "selectScheme",
          slug: workflow.selectedSchemeSlug,
        },
        appendAssistantReply: true,
      }
    );
  }, [executeTurn, workflow.selectedSchemeSlug]);

  const toggleApplicationStep = useCallback(
    async (schemeSlug: string, stepIndex: number, completed: boolean) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        { applicationStepUpdate: { schemeSlug, stepIndex, completed } },
        {
          failedAction: { type: "selectScheme", slug: schemeSlug },
          appendAssistantReply: false,
        }
      );
    },
    [executeTurn]
  );

  const saveApplicationReference = useCallback(
    async (
      schemeSlug: string,
      referenceNumber: string,
      confirmed: boolean
    ) => {
      if (!sessionIdRef.current) return;
      await executeTurn(
        {
          applicationReference: {
            schemeSlug,
            referenceNumber,
            confirmed,
          },
        },
        {
          failedAction: { type: "selectScheme", slug: schemeSlug },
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
        { message: failed.text, detailLevel: failed.detailLevel ?? "quick" },
        {
          failedAction: failed,
          optimisticMessageId: failed.messageId,
          appendAssistantReply: true,
        }
      );
    } else if (failed.type === "chip") {
      await executeTurn(
        {
          directFactPatch: { [failed.fact]: failed.value },
          chipLabel: failed.label,
        },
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

  const stopTurn = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    requestSeqRef.current += 1;
    setStatus("idle");
  }, []);

  const startNewSession = useCallback(async () => {
    abortControllerRef.current?.abort();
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
    workflow,
    checklist,
    selectedSchemeGuide,
    status,
    error,
    unseenResultChanges,
    clearUnseenResultChanges,
    history,
    historyAuthenticated,
    historyLoading,
    refreshHistory,
    loadSessionById,
    deleteSessionById,
    sendMessage,
    stopTurn,
    answerChip,
    skipFact,
    editFact,
    removeFact,
    selectScheme,
    toggleDocumentAvailability,
    verifyDocumentFile,
    proceedToApplication,
    toggleApplicationStep,
    saveApplicationReference,
    setLanguage,
    setCaregiverMode,
    retry,
    reloadSchemes: () => loadSchemeCatalog(true),
    startNewSession,
  };
}
