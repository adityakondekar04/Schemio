import type {
  CopilotUiAction,
  CopilotWorkflowState,
  SchemeChecklistSummary,
} from "@/lib/chat/workflow";
import type { PivotRecommendation, SchemeEvaluation } from "@/lib/engine";
import { formatFactValue, getFactLabel, type Lang } from "@/lib/i18n";
import type { FactKey, FactProvenanceMap, UserProfileFacts } from "@/lib/types/facts";
import type { SchemeGuide } from "@/lib/types/guides";

export const COPILOT_SESSION_KEY = "schemio-copilot-session-id";
export const COPILOT_LANG_KEY = "schemio-lang";
export const COPILOT_CAREGIVER_KEY = "schemio-caregiver-mode";

export type CopilotStatus = "booting" | "idle" | "sending" | "error";

export interface CopilotStarterChip {
  label: string;
  message: string;
}

export interface CopilotDisplayChip {
  label: string;
  value: string | number | boolean;
}

export interface CopilotNextQuestion {
  fact: FactKey;
  prompt: string;
  chips: CopilotDisplayChip[];
  why: string;
}

export interface CopilotMessageTrace {
  extractedSummary: string;
  factCount: number;
  eligibleCount: number;
  totalSchemes: number;
  needsConfirmation?: string[];
  extractionFailed?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  /** Present on error-retained user messages to enable one-click retry. */
  failed?: boolean;
  /** Quiet expandable rule-engine trace attached to assistant turns. */
  trace?: CopilotMessageTrace;
  /** Clickable eligible scheme slugs surfaced inline beneath assistant prose. */
  eligibleSlugs?: string[];
  /** Structured UI actions rendered inline beneath assistant messages. */
  uiActions?: CopilotUiAction[];
  replyMode?: "qwen" | "deterministic";
}

export interface CopilotHistoryItem {
  id: string;
  title: string;
  language: Lang;
  caregiverMode: boolean;
  status: string;
  factsCount: number;
  messageCount: number;
  eligibleCount: number;
  needsInfoCount: number;
  createdAt: string;
  updatedAt: string;
}

export type HistoryGroupKey = "today" | "yesterday" | "earlier";

export interface HistoryGroup {
  key: HistoryGroupKey;
  items: CopilotHistoryItem[];
}

export interface CopilotVerdictCounts {
  eligible: number;
  needsInfo: number;
  ineligible: number;
}

export interface CopilotSessionPayload {
  sessionId: string;
  language: Lang;
  caregiverMode: boolean;
  initialPrompt: string;
  quickChips: CopilotStarterChip[];
  seededFacts?: UserProfileFacts;
  facts?: UserProfileFacts;
  provenance?: FactProvenanceMap;
  messages?: {
    role: "user" | "assistant";
    content: string;
    timestamp: string;
    uiActions?: CopilotUiAction[];
  }[];
  asked?: FactKey[];
  workflow?: CopilotWorkflowState;
  checklist?: SchemeChecklistSummary | null;
  selectedSchemeGuide?: SchemeGuide | null;
  evaluationSnapshot?: {
    asked?: FactKey[];
    schemes?: SchemeEvaluation[];
    pivots?: PivotRecommendation[];
    nextQuestion?: CopilotNextQuestion | null;
    readyForReview?: boolean;
    workflow?: CopilotWorkflowState;
    uiActions?: CopilotUiAction[];
  };
}

export interface CopilotTurnPayload {
  sessionId: string;
  language: Lang;
  caregiverMode: boolean;
  extractedFacts: UserProfileFacts;
  appliedFacts?: Partial<UserProfileFacts>;
  mergedFacts: UserProfileFacts;
  provenance: FactProvenanceMap;
  asked: FactKey[];
  schemes: SchemeEvaluation[];
  pivots: PivotRecommendation[];
  nextQuestion?: CopilotNextQuestion;
  needsConfirmation: { fact: FactKey; value: unknown; confidence?: number }[];
  extractionFailed: boolean;
  readyForReview: boolean;
  workflow?: CopilotWorkflowState;
  uiActions?: CopilotUiAction[];
  checklist?: SchemeChecklistSummary | null;
  selectedSchemeGuide?: SchemeGuide | null;
  assistantReply?: string;
  replyMode?: "qwen" | "deterministic";
  mode: "qwen" | "mock";
}

const VERDICT_SORT_ORDER: Record<SchemeEvaluation["verdict"], number> = {
  ELIGIBLE: 0,
  INSUFFICIENT_INFO: 1,
  INELIGIBLE: 2,
};

/** Computes eligible / needs-info / ineligible counts for announcements and headers. */
export function computeVerdictCounts(
  schemes: readonly SchemeEvaluation[]
): CopilotVerdictCounts {
  let eligible = 0;
  let needsInfo = 0;
  let ineligible = 0;

  for (const s of schemes) {
    if (s.verdict === "ELIGIBLE") eligible += 1;
    else if (s.verdict === "INSUFFICIENT_INFO") needsInfo += 1;
    else ineligible += 1;
  }

  return { eligible, needsInfo, ineligible };
}

/**
 * Counts how many scheme verdicts changed between two evaluations.
 * Powers the mobile Results tab badge when verdicts update in the background.
 */
export function countVerdictChanges(
  prev: readonly SchemeEvaluation[],
  next: readonly SchemeEvaluation[]
): number {
  if (next.length === 0) return 0;
  const prevMap = new Map<string, SchemeEvaluation["verdict"]>();
  for (const item of prev) {
    prevMap.set(item.slug, item.verdict);
  }

  let changed = 0;
  for (const item of next) {
    const oldVerdict = prevMap.get(item.slug);
    if (oldVerdict !== item.verdict) {
      changed += 1;
    }
  }
  return changed;
}

/** Sorts evaluations ELIGIBLE → INSUFFICIENT_INFO → INELIGIBLE, then by slug. */
export function sortSchemesByVerdict(
  schemes: readonly SchemeEvaluation[]
): SchemeEvaluation[] {
  return [...schemes].sort((a, b) => {
    const rankDiff = VERDICT_SORT_ORDER[a.verdict] - VERDICT_SORT_ORDER[b.verdict];
    if (rankDiff !== 0) return rankDiff;
    return a.slug.localeCompare(b.slug);
  });
}

/** Guards against stale out-of-order network responses overwriting newer state. */
export function shouldAcceptResponse(
  responseSeq: number,
  latestSeq: number
): boolean {
  return responseSeq === latestSeq;
}

/** Formats extracted facts into a compact localized summary string (e.g. "Age 62, Disability % 80%"). */
export function formatFactsSummaryList(
  lang: Lang,
  facts: Partial<UserProfileFacts>
): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(facts)) {
    if (value === undefined || value === null) continue;
    parts.push(`${getFactLabel(lang, key)} ${formatFactValue(lang, key, value)}`);
  }
  return parts.join(", ");
}

/** True when the "Review & approve facts" CTA should be enabled. */
export function canProceedToReview(
  readyForReview: boolean,
  schemes: readonly SchemeEvaluation[]
): boolean {
  return readyForReview || schemes.some((s) => s.verdict === "ELIGIBLE");
}

/** Groups chat history items into Today / Yesterday / Earlier buckets. */
export function groupHistoryByDate(
  items: readonly CopilotHistoryItem[],
  now: Date = new Date()
): HistoryGroup[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const today: CopilotHistoryItem[] = [];
  const yesterday: CopilotHistoryItem[] = [];
  const earlier: CopilotHistoryItem[] = [];

  for (const item of items) {
    const ts = new Date(item.updatedAt).getTime();
    if (ts >= startOfToday) today.push(item);
    else if (ts >= startOfYesterday) yesterday.push(item);
    else earlier.push(item);
  }

  const groups: HistoryGroup[] = [];
  if (today.length > 0) groups.push({ key: "today", items: today });
  if (yesterday.length > 0) groups.push({ key: "yesterday", items: yesterday });
  if (earlier.length > 0) groups.push({ key: "earlier", items: earlier });
  return groups;
}

/** Cleans legacy `[Updated facts: foo, bar]` strings from older sessions. */
export function formatRestoredMessageContent(
  lang: Lang,
  rawContent: string
): string {
  const match = /^\[Updated facts:\s*(.+?)\]$/.exec(rawContent.trim());
  if (!match) return rawContent;
  const labels = match[1]!
    .split(",")
    .map((k) => getFactLabel(lang, k.trim()))
    .filter(Boolean);
  return labels.length > 0 ? labels.join(", ") : rawContent;
}

/** Creates a stable client-side message id without relying on crypto.randomUUID in older contexts. */
export function createMessageId(prefix: string, seq: number): string {
  return `${prefix}-${Date.now()}-${seq}`;
}
