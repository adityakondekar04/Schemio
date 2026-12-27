import type { SchemeRuleDocument } from "@/lib/types/rules";
import type {
  PivotAlternative,
  PivotRecommendation,
  SchemeEvaluation,
} from "./types";

export interface CategorizedPivots {
  /** Schemes blocked solely by fixable prerequisites (e.g. missing UDID or DBT seeding). */
  fixableNow: PivotRecommendation[];
  /** Schemes blocked by at least one permanent eligibility or exclusion rule. */
  permanent: PivotRecommendation[];
}

/**
 * Finds alternative scheme pivots for every `INELIGIBLE` scheme evaluation.
 *
 * - Primary `reason` prioritizes the first failing hard clause (with citation),
 *   falling back to the first fixable gap when a scheme fails only on prerequisites.
 * - Filters `scheme.alternativeSchemeSlugs` to alternatives currently `ELIGIBLE`
 *   or `INSUFFICIENT_INFO`, ranking `ELIGIBLE` alternatives ahead of `INSUFFICIENT_INFO`
 *   while preserving curated priority order within each tier.
 */
export function findPivots(
  evals: readonly SchemeEvaluation[],
  schemes: readonly SchemeRuleDocument[]
): PivotRecommendation[] {
  const schemeBySlug = new Map<string, SchemeRuleDocument>(
    schemes.map((scheme) => [scheme.slug, scheme])
  );
  const evalBySlug = new Map<string, SchemeEvaluation>(
    evals.map((evaluation) => [evaluation.slug, evaluation])
  );

  const pivots: PivotRecommendation[] = [];

  for (const evaluation of evals) {
    if (evaluation.verdict !== "INELIGIBLE") {
      continue;
    }

    const scheme = schemeBySlug.get(evaluation.slug);
    if (!scheme) {
      continue;
    }

    const permanentBlocks = evaluation.failed.hardExclusions;
    const fixableNow = evaluation.failed.fixableGaps;
    const primaryReason = permanentBlocks[0] ?? fixableNow[0];

    if (!primaryReason) {
      continue;
    }

    const seenAlternatives = new Set<string>();
    const eligibleAlternatives: PivotAlternative[] = [];
    const insufficientAlternatives: PivotAlternative[] = [];

    for (const altSlug of scheme.alternativeSchemeSlugs) {
      if (altSlug === scheme.slug || seenAlternatives.has(altSlug)) {
        continue;
      }
      seenAlternatives.add(altSlug);

      const altEval = evalBySlug.get(altSlug);
      if (!altEval) {
        continue;
      }

      if (altEval.verdict === "ELIGIBLE") {
        eligibleAlternatives.push({ slug: altSlug, verdict: "ELIGIBLE" });
      } else if (altEval.verdict === "INSUFFICIENT_INFO") {
        insufficientAlternatives.push({
          slug: altSlug,
          verdict: "INSUFFICIENT_INFO",
        });
      }
    }

    pivots.push({
      from: scheme.slug,
      reason: primaryReason,
      fixableNow,
      permanentBlocks,
      alternatives: [...eligibleAlternatives, ...insufficientAlternatives],
    });
  }

  return pivots;
}

/**
 * Separates pivot recommendations into actionable "fixable now" gaps
 * (only fixable prerequisites failed, with `fixHint`) vs "permanent" exclusions.
 */
export function categorizePivots(
  evals: readonly SchemeEvaluation[],
  schemes: readonly SchemeRuleDocument[]
): CategorizedPivots {
  const all = findPivots(evals, schemes);
  const fixableNow: PivotRecommendation[] = [];
  const permanent: PivotRecommendation[] = [];

  for (const pivot of all) {
    const isOnlyFixableWithHint =
      pivot.permanentBlocks.length === 0 &&
      pivot.fixableNow.length > 0 &&
      pivot.fixableNow.some((gap) => Boolean(gap.predicate.fixHint));

    if (isOnlyFixableWithHint) {
      fixableNow.push(pivot);
    } else {
      permanent.push(pivot);
    }
  }

  return { fixableNow, permanent };
}
