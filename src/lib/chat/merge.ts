import type { SchemeEvaluation } from "@/lib/engine";
import {
  UserProfileFactsSchema,
  type FactKey,
  type FactProvenance,
  type FactProvenanceMap,
  type UserProfileFacts,
} from "@/lib/types/facts";
import type { ChatState } from "./state";

export type FactSource = FactProvenance["source"];

/**
 * Strict precedence lattice:
 * `user_verified` (3) > `chip_selected` (2) > `llm_extracted` (1)
 *
 * A lower-precedence source may NEVER overwrite a higher-precedence fact.
 */
export const SOURCE_PRECEDENCE: Record<FactSource, number> = {
  llm_extracted: 1,
  chip_selected: 2,
  user_verified: 3,
};

export interface MergeFactsMeta {
  evidence?: Partial<Record<FactKey, string>>;
  confidence?: Partial<Record<FactKey, number>>;
  note?: string;
  updatedAt?: string;
}

export interface MergeFactsResult {
  nextState: ChatState;
  appliedFacts: Partial<UserProfileFacts>;
  rejectedByPrecedence: FactKey[];
}

/**
 * Pure precedence-aware fact merger.
 *
 * Validates each incoming fact against `UserProfileFactsSchema.shape`, checks
 * existing provenance rank, and only applies entries whose source precedence
 * is >= the stored source precedence. Never mutates the input `state`.
 */
export function mergeFacts(
  state: Readonly<ChatState>,
  patch: Partial<UserProfileFacts>,
  source: FactSource,
  meta: MergeFactsMeta = {}
): MergeFactsResult {
  const updatedAt = meta.updatedAt ?? new Date().toISOString();
  const incomingRank = SOURCE_PRECEDENCE[source];
  const shape = UserProfileFactsSchema.shape;

  const nextFacts: UserProfileFacts = { ...state.facts };
  const nextProvenance: FactProvenanceMap = { ...state.provenance };
  const appliedFacts: Partial<UserProfileFacts> = {};
  const rejectedByPrecedence: FactKey[] = [];

  for (const [rawKey, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const key = rawKey as FactKey;
    const fieldSchema = shape[key];
    if (!fieldSchema) continue;

    const validated = fieldSchema.safeParse(value);
    if (!validated.success || validated.data === undefined) continue;

    const existingProv = state.provenance[key];
    const existingRank = existingProv
      ? SOURCE_PRECEDENCE[existingProv.source]
      : 0;

    if (existingProv && incomingRank < existingRank) {
      rejectedByPrecedence.push(key);
      continue;
    }

    (nextFacts as Record<string, unknown>)[key] = validated.data;
    (appliedFacts as Record<string, unknown>)[key] = validated.data;

    const evidenceQuote = meta.evidence?.[key];
    const confidence = meta.confidence?.[key];

    nextProvenance[key] = {
      value: validated.data,
      source,
      ...(evidenceQuote ? { evidenceQuote } : {}),
      ...(typeof confidence === "number" ? { confidence } : {}),
      ...(meta.note ? { note: meta.note } : {}),
      updatedAt,
    };
  }

  return {
    nextState: {
      ...state,
      facts: nextFacts,
      provenance: nextProvenance,
    },
    appliedFacts,
    rejectedByPrecedence,
  };
}

/**
 * Determines whether the Co-Pilot conversation is ready to transition to the
 * HITL Fact Verification / Approval Card (Shift 07):
 * - No `INSUFFICIENT_INFO` scheme remains, OR
 * - At least 3 follow-up questions have been asked (`asked.length >= 3`), OR
 * - At least 1 scheme is `ELIGIBLE` and the user explicitly requested review.
 */
export function computeReadyForReview(
  evaluations: readonly SchemeEvaluation[],
  asked: readonly FactKey[],
  userRequestedReview: boolean = false
): boolean {
  const hasInsufficient = evaluations.some(
    (e) => e.verdict === "INSUFFICIENT_INFO"
  );
  if (!hasInsufficient) {
    return true;
  }
  if (asked.length >= 3) {
    return true;
  }
  if (userRequestedReview && evaluations.some((e) => e.verdict === "ELIGIBLE")) {
    return true;
  }
  return false;
}
