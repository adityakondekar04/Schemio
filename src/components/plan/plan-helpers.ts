import type { ActionPlan, SchemeEvaluation } from "@/lib/engine/types";
import type { Lang } from "@/lib/i18n";
import type { VerifiedPlanSchemeSummary } from "@/lib/plan/types";

export const PLAN_PROGRESS_KEY_PREFIX = "schemio-plan-progress:";

export function getPlanProgressStorageKey(token: string): string {
  return `${PLAN_PROGRESS_KEY_PREFIX}${token}`;
}

export function makeStepCheckKey(slug: string, docId: string): string {
  return `${slug}::${docId}`;
}

export function getLocalizedSchemeName(
  scheme: Pick<VerifiedPlanSchemeSummary, "name" | "localizedNames">,
  lang: Lang
): string {
  if (lang === "hi" && scheme.localizedNames.hi) {
    return scheme.localizedNames.hi;
  }
  if (lang === "mr" && scheme.localizedNames.mr) {
    return scheme.localizedNames.mr;
  }
  return scheme.name;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00.000Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function partitionPlanSchemes(
  schemes: readonly VerifiedPlanSchemeSummary[],
  verdictsTrace: readonly SchemeEvaluation[],
  actionPlans: readonly ActionPlan[]
): {
  eligible: {
    scheme: VerifiedPlanSchemeSummary;
    evaluation: SchemeEvaluation;
    plan: ActionPlan;
  }[];
  insufficientInfo: {
    scheme: VerifiedPlanSchemeSummary;
    evaluation: SchemeEvaluation;
  }[];
  latestVerifiedDate: string;
} {
  const evalMap = new Map(verdictsTrace.map((e) => [e.slug, e]));
  const planMap = new Map(actionPlans.map((p) => [p.slug, p]));

  const eligible: {
    scheme: VerifiedPlanSchemeSummary;
    evaluation: SchemeEvaluation;
    plan: ActionPlan;
  }[] = [];
  const insufficientInfo: {
    scheme: VerifiedPlanSchemeSummary;
    evaluation: SchemeEvaluation;
  }[] = [];

  let latestVerifiedDate = "";

  for (const scheme of schemes) {
    if (scheme.lastVerifiedDate > latestVerifiedDate) {
      latestVerifiedDate = scheme.lastVerifiedDate;
    }
    const evaluation = evalMap.get(scheme.slug);
    if (!evaluation) continue;

    if (scheme.verdict === "ELIGIBLE") {
      const plan = planMap.get(scheme.slug);
      if (plan) {
        eligible.push({ scheme, evaluation, plan });
      }
    } else if (scheme.verdict === "INSUFFICIENT_INFO") {
      insufficientInfo.push({ scheme, evaluation });
    }
  }

  return { eligible, insufficientInfo, latestVerifiedDate };
}
