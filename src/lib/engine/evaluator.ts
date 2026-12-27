import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import type {
  AtomicPredicate,
  RuleExpression,
  SchemeRuleDocument,
} from "@/lib/types/rules";
import {
  evaluateIncomeComparison,
  resolveIncomeRange,
  type TriState,
} from "./income";
import type { PredicateResult, SchemeEvaluation, Verdict } from "./types";

const INCOME_COMPARISON_OPS = new Set(["lte", "lt", "gte", "gt"]);

/**
 * Resolves the effective value of a fact without mutating `facts`.
 *
 * Domain-sound cross-fact derivations:
 * - If `has_disability === false` and `disability_percentage` is omitted,
 *   the effective disability percentage is `0` so severe/benchmark PwD schemes
 *   immediately evaluate to `FAIL` rather than asking for a disability percentage.
 * - If `disability_percentage` is a finite number and `has_disability` is omitted,
 *   `has_disability` resolves to `disability_percentage > 0`.
 */
function resolveFactValue(
  facts: Readonly<UserProfileFacts>,
  key: FactKey
): unknown {
  const direct = facts[key];
  if (direct !== undefined) {
    return direct;
  }

  if (key === "disability_percentage" && facts.has_disability === false) {
    return 0;
  }

  if (
    key === "has_disability" &&
    typeof facts.disability_percentage === "number" &&
    Number.isFinite(facts.disability_percentage)
  ) {
    return facts.disability_percentage > 0;
  }

  return undefined;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Evaluates a single atomic predicate using sound 3-valued (Kleene) semantics.
 * Never throws on malformed/mismatched fact types — returns `UNKNOWN` instead.
 */
function evaluateAtomicPredicate(
  facts: Readonly<UserProfileFacts>,
  predicate: AtomicPredicate
): PredicateResult {
  // Income predicates delegate to closed-interval arithmetic so coarse signup
  // bands (e.g. "under_1l") resolve PASS/FAIL when unambiguous and UNKNOWN on straddle.
  if (predicate.fact === "annual_family_income_inr") {
    const actual =
      facts.annual_family_income_inr !== undefined
        ? facts.annual_family_income_inr
        : facts.income_band;

    if (
      INCOME_COMPARISON_OPS.has(predicate.op) &&
      isFiniteNumber(predicate.value)
    ) {
      const result = evaluateIncomeComparison(
        facts,
        predicate.op as "lte" | "lt" | "gte" | "gt",
        predicate.value
      );
      return { predicate, result, actual };
    }

    if (
      (predicate.op === "eq" || predicate.op === "neq") &&
      isFiniteNumber(predicate.value)
    ) {
      const range = resolveIncomeRange(facts);
      if (!range) {
        return { predicate, result: "UNKNOWN", actual };
      }
      if (range.source === "exact") {
        const matches = range.min === predicate.value;
        const result: TriState =
          predicate.op === "eq"
            ? matches
              ? "PASS"
              : "FAIL"
            : matches
              ? "FAIL"
              : "PASS";
        return { predicate, result, actual };
      }
      const outsideBand =
        predicate.value < range.min || predicate.value > range.max;
      if (outsideBand) {
        return {
          predicate,
          result: predicate.op === "eq" ? "FAIL" : "PASS",
          actual,
        };
      }
      return { predicate, result: "UNKNOWN", actual };
    }
  }

  const actual = resolveFactValue(facts, predicate.fact);

  // Strictly check `=== undefined` so `0`, `false`, and `""` are treated as present facts.
  if (actual === undefined) {
    return { predicate, result: "UNKNOWN", actual: undefined };
  }

  const expected = predicate.value;
  let result: TriState;

  switch (predicate.op) {
    case "is_true":
      result =
        typeof actual === "boolean"
          ? actual === true
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "is_false":
      result =
        typeof actual === "boolean"
          ? actual === false
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "eq":
      result = actual === expected ? "PASS" : "FAIL";
      break;

    case "neq":
      result = actual !== expected ? "PASS" : "FAIL";
      break;

    case "gt":
      result =
        isFiniteNumber(actual) && isFiniteNumber(expected)
          ? actual > expected
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "gte":
      result =
        isFiniteNumber(actual) && isFiniteNumber(expected)
          ? actual >= expected
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "lt":
      result =
        isFiniteNumber(actual) && isFiniteNumber(expected)
          ? actual < expected
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "lte":
      result =
        isFiniteNumber(actual) && isFiniteNumber(expected)
          ? actual <= expected
            ? "PASS"
            : "FAIL"
          : "UNKNOWN";
      break;

    case "in":
      result = Array.isArray(expected)
        ? expected.includes(actual as never)
          ? "PASS"
          : "FAIL"
        : "UNKNOWN";
      break;

    case "not_in":
      result = Array.isArray(expected)
        ? !expected.includes(actual as never)
          ? "PASS"
          : "FAIL"
        : "UNKNOWN";
      break;

    default:
      result = "UNKNOWN";
  }

  return { predicate, result, actual };
}

/**
 * Single-pass recursive Kleene 3-valued AST evaluator.
 *
 * Truth tables:
 * - `all`: empty -> PASS; any FAIL -> FAIL (overrides UNKNOWN); all PASS -> PASS; else UNKNOWN
 * - `any`: empty -> FAIL; any PASS -> PASS (overrides UNKNOWN); all FAIL -> FAIL; else UNKNOWN
 *
 * Every leaf is visited once (no short-circuit skipping) so the proof trace
 * captures all satisfied citations, hard exclusions, fixable gaps, and unknown facts.
 */
function evaluateExpression(
  facts: Readonly<UserProfileFacts>,
  expr: RuleExpression,
  leaves: PredicateResult[]
): TriState {
  if ("all" in expr) {
    if (expr.all.length === 0) {
      return "PASS";
    }
    let hasUnknown = false;
    let hasFail = false;
    for (const child of expr.all) {
      const childResult = evaluateExpression(facts, child, leaves);
      if (childResult === "FAIL") {
        hasFail = true;
      } else if (childResult === "UNKNOWN") {
        hasUnknown = true;
      }
    }
    if (hasFail) return "FAIL";
    if (hasUnknown) return "UNKNOWN";
    return "PASS";
  }

  if ("any" in expr) {
    if (expr.any.length === 0) {
      return "FAIL";
    }
    let hasPass = false;
    let hasUnknown = false;
    for (const child of expr.any) {
      const childResult = evaluateExpression(facts, child, leaves);
      if (childResult === "PASS") {
        hasPass = true;
      } else if (childResult === "UNKNOWN") {
        hasUnknown = true;
      }
    }
    if (hasPass) return "PASS";
    if (hasUnknown) return "UNKNOWN";
    return "FAIL";
  }

  const leaf = evaluateAtomicPredicate(facts, expr);
  leaves.push(leaf);
  return leaf.result;
}

function triToVerdict(tri: TriState): Verdict {
  switch (tri) {
    case "PASS":
      return "ELIGIBLE";
    case "FAIL":
      return "INELIGIBLE";
    case "UNKNOWN":
      return "INSUFFICIENT_INFO";
  }
}

/**
 * Deterministically evaluates a single scheme rule document against user facts,
 * returning the tri-state verdict and complete serializable proof trace.
 */
export function evaluateScheme(
  facts: Readonly<UserProfileFacts>,
  scheme: Readonly<SchemeRuleDocument>
): SchemeEvaluation {
  const leaves: PredicateResult[] = [];
  const rootTri = evaluateExpression(facts, scheme.rules, leaves);

  const passed: PredicateResult[] = [];
  const hardExclusions: PredicateResult[] = [];
  const fixableGaps: PredicateResult[] = [];
  const unknown: PredicateResult[] = [];

  for (const leaf of leaves) {
    if (leaf.result === "PASS") {
      passed.push(leaf);
    } else if (leaf.result === "UNKNOWN") {
      unknown.push(leaf);
    } else if (leaf.predicate.fixable === true) {
      fixableGaps.push(leaf);
    } else {
      hardExclusions.push(leaf);
    }
  }

  return {
    slug: scheme.slug,
    version: scheme.version,
    verdict: triToVerdict(rootTri),
    passed,
    failed: {
      hardExclusions,
      fixableGaps,
    },
    unknown,
  };
}

/**
 * Deterministically evaluates a collection of schemes in input order.
 */
export function evaluateSchemes(
  facts: Readonly<UserProfileFacts>,
  schemes: readonly Readonly<SchemeRuleDocument>[]
): SchemeEvaluation[] {
  return schemes.map((scheme) => evaluateScheme(facts, scheme));
}
