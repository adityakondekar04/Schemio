import type { IncomeBand, UserProfileFacts } from "@/lib/types/facts";

export type TriState = "PASS" | "FAIL" | "UNKNOWN";

export const BAND_RANGES: Record<IncomeBand, readonly [number, number]> = {
  under_1l: [0, 100_000],
  "1l_2_5l": [100_001, 250_000],
  "2_5l_5l": [250_001, 500_000],
  "5l_8l": [500_001, 800_000],
  above_8l: [800_001, Number.POSITIVE_INFINITY],
};

export interface IncomeRange {
  min: number;
  max: number;
  source: "exact" | "band";
}

/**
 * Resolves a household's annual income into a closed interval `[min, max]`.
 * An exact numeric amount always takes precedence over a coarse sign-up band.
 */
export function resolveIncomeRange(
  facts: Pick<UserProfileFacts, "annual_family_income_inr" | "income_band">
): IncomeRange | undefined {
  if (
    typeof facts.annual_family_income_inr === "number" &&
    Number.isFinite(facts.annual_family_income_inr) &&
    facts.annual_family_income_inr >= 0
  ) {
    return {
      min: facts.annual_family_income_inr,
      max: facts.annual_family_income_inr,
      source: "exact",
    };
  }

  if (facts.income_band && facts.income_band in BAND_RANGES) {
    const [min, max] = BAND_RANGES[facts.income_band];
    return { min, max, source: "band" };
  }

  return undefined;
}

/**
 * Evaluates a numeric threshold comparison against an income interval using
 * sound tri-state interval arithmetic:
 * - Returns `PASS` only if every value in `[min, max]` satisfies the predicate.
 * - Returns `FAIL` only if no value in `[min, max]` can satisfy the predicate.
 * - Returns `UNKNOWN` when a coarse band straddles the threshold (prompting one follow-up).
 */
export function evaluateIncomeComparison(
  facts: Pick<UserProfileFacts, "annual_family_income_inr" | "income_band">,
  op: "lte" | "lt" | "gte" | "gt",
  threshold: number
): TriState {
  const range = resolveIncomeRange(facts);
  if (!range) return "UNKNOWN";

  switch (op) {
    case "lte":
      if (range.max <= threshold) return "PASS";
      if (range.min > threshold) return "FAIL";
      return "UNKNOWN";
    case "lt":
      if (range.max < threshold) return "PASS";
      if (range.min >= threshold) return "FAIL";
      return "UNKNOWN";
    case "gte":
      if (range.min >= threshold) return "PASS";
      if (range.max < threshold) return "FAIL";
      return "UNKNOWN";
    case "gt":
      if (range.min > threshold) return "PASS";
      if (range.max <= threshold) return "FAIL";
      return "UNKNOWN";
  }
}
