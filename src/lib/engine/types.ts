import type { ApplicationMode } from "@/lib/types/documents";
import type { FactKey } from "@/lib/types/facts";
import type { Verdict } from "@/lib/types/personas";
import type { QuestionDefinition } from "@/lib/types/questions";
import type { AtomicPredicate } from "@/lib/types/rules";
import type { TriState } from "./income";

export type { TriState as Tri, Verdict };

export interface PredicateResult {
  predicate: AtomicPredicate;
  result: TriState;
  actual?: unknown;
}

export interface FailedPredicates {
  hardExclusions: PredicateResult[];
  fixableGaps: PredicateResult[];
}

export interface SchemeEvaluation {
  slug: string;
  version: number;
  verdict: Verdict;
  passed: PredicateResult[];
  failed: FailedPredicates;
  unknown: PredicateResult[];
}

export interface NextQuestion {
  fact: FactKey;
  score: number;
  blockedSchemes: string[];
  question: QuestionDefinition;
}

export interface PivotAlternative {
  slug: string;
  verdict: Extract<Verdict, "ELIGIBLE" | "INSUFFICIENT_INFO">;
}

export interface PivotRecommendation {
  from: string;
  reason: PredicateResult;
  fixableNow: PredicateResult[];
  permanentBlocks: PredicateResult[];
  alternatives: PivotAlternative[];
}

export interface PlanStep {
  docId: string;
  name: string;
  status: "completed" | "pending";
  isStepZero: boolean;
  mode: ApplicationMode;
  estimatedDays: number;
  startByDate?: string;
  portalUrl: string;
}

export interface TripSummary {
  online: number;
  visits: number;
}

export interface DeadlineAssessment {
  date: string;
  daysLeft: number;
  atRisk: boolean;
}

export interface ActionPlan {
  slug: string;
  steps: PlanStep[];
  criticalPathDays: number;
  tripSummary: TripSummary;
  deadline?: DeadlineAssessment;
}
