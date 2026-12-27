import type { ActionPlan, SchemeEvaluation } from "@/lib/engine/types";
import type { Lang } from "@/lib/i18n";
import type { FactProvenanceMap, UserProfileFacts } from "@/lib/types/facts";
import type { Verdict } from "@/lib/types/personas";

export const PLAN_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export interface StoredApprovedFactsPayload {
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  digest: string;
  language: Lang;
  caregiverMode: boolean;
}

export interface VerifiedPlanSchemeSummary {
  slug: string;
  name: string;
  localizedNames: { hi: string; mr: string };
  benefitSummary: string;
  level: "central" | "state";
  state: string | null;
  verdict: Verdict;
  officialPortalUrl: string;
  applicationMode: "online_only" | "hybrid" | "in_person_required";
  deadline: {
    type: "rolling" | "fixed";
    date?: string;
    label: string;
  } | null;
  lastVerifiedDate: string;
  version: number;
}

export interface VerifiedPlanPayload {
  planId: string;
  approvedFacts: UserProfileFacts;
  approvedProvenance: FactProvenanceMap;
  schemes: VerifiedPlanSchemeSummary[];
  verdictsTrace: SchemeEvaluation[];
  actionPlans: ActionPlan[];
  auditLog: {
    approvedAt: string;
    schemeVersions: Record<string, number>;
  };
  language: Lang;
  caregiverMode: boolean;
}

export interface ApprovePlanResponse {
  planId: string;
  checklistToken: string;
  auditTimestamp: string;
  planUrl: string;
  idempotentReplay: boolean;
}
