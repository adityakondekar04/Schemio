import { describe, expect, it } from "vitest";
import {
  deepFreeze,
  loadSchemeBySlug,
  loadSchemeFixtures,
} from "@/lib/__tests__/fixtures";
import type { UserProfileFacts } from "@/lib/types/facts";
import type {
  AtomicPredicate,
  RuleExpression,
  SchemeRuleDocument,
} from "@/lib/types/rules";
import { evaluateScheme, evaluateSchemes } from "./evaluator";

function makePredicate(
  overrides: Partial<AtomicPredicate> & { id: string }
): AtomicPredicate {
  return {
    fact: "age",
    op: "gte",
    value: 18,
    kind: "eligibility",
    fixable: false,
    citation: {
      clauseId: `CLAUSE-${overrides.id}`,
      summary: `Test predicate ${overrides.id}`,
      sourceTitle: "Test Source",
      sourceUrl: "https://example.gov.in",
      verifiedDate: "2026-12-27",
    },
    ...overrides,
  };
}

function makeSyntheticScheme(rules: RuleExpression): SchemeRuleDocument {
  return {
    slug: "synthetic-test-scheme",
    name: "Synthetic Test Scheme",
    localizedNames: { hi: "टेस्ट", mr: "चाचणी" },
    department: "Test Dept",
    level: "central",
    version: 1,
    lastVerifiedDate: "2026-12-27",
    benefitSummary: "Synthetic test benefit",
    applicationMode: "online_only",
    officialPortalUrl: "https://example.gov.in",
    tags: ["test"],
    rules,
    requiredDocuments: [],
    alternativeSchemeSlugs: [],
  };
}

describe("evaluateScheme — Kleene 3-valued logic & operators", () => {
  it("evaluates all atomic operators including in, not_in, eq, neq, numeric comparisons, and booleans", () => {
    const scheme = makeSyntheticScheme({
      all: [
        makePredicate({ id: "P-EQ", fact: "state", op: "eq", value: "Maharashtra" }),
        makePredicate({ id: "P-NEQ", fact: "gender", op: "neq", value: "other" }),
        makePredicate({ id: "P-GT", fact: "age", op: "gt", value: 17 }),
        makePredicate({ id: "P-GTE", fact: "age", op: "gte", value: 18 }),
        makePredicate({ id: "P-LT", fact: "age", op: "lt", value: 65 }),
        makePredicate({ id: "P-LTE", fact: "age", op: "lte", value: 60 }),
        makePredicate({
          id: "P-IN",
          fact: "occupation",
          op: "in",
          value: ["self_employed", "unemployed"],
        }),
        makePredicate({
          id: "P-NOT-IN",
          fact: "category",
          op: "not_in",
          value: ["sc", "st"],
        }),
        makePredicate({
          id: "P-TRUE",
          fact: "has_aadhaar",
          op: "is_true",
          value: undefined,
        }),
        makePredicate({
          id: "P-FALSE",
          fact: "owns_four_wheeler",
          op: "is_false",
          value: undefined,
        }),
      ],
    });

    const facts: UserProfileFacts = {
      state: "Maharashtra",
      gender: "female",
      age: 35,
      occupation: "self_employed",
      category: "obc",
      has_aadhaar: true,
      owns_four_wheeler: false,
    };

    const res = evaluateScheme(deepFreeze(facts), deepFreeze(scheme));
    expect(res.verdict).toBe("ELIGIBLE");
    expect(res.passed).toHaveLength(10);
    expect(res.failed.hardExclusions).toHaveLength(0);
    expect(res.failed.fixableGaps).toHaveLength(0);
    expect(res.unknown).toHaveLength(0);
  });

  it("enforces Kleene AND: FAIL overrides UNKNOWN inside `all`", () => {
    const scheme = makeSyntheticScheme({
      all: [
        makePredicate({ id: "P-UNKNOWN", fact: "age", op: "gte", value: 18 }),
        makePredicate({
          id: "P-FAIL",
          fact: "owns_four_wheeler",
          op: "is_false",
          value: undefined,
          kind: "exclusion",
        }),
      ],
    });

    const res = evaluateScheme({ owns_four_wheeler: true }, scheme);
    expect(res.verdict).toBe("INELIGIBLE");
    expect(res.failed.hardExclusions.map((p) => p.predicate.id)).toEqual([
      "P-FAIL",
    ]);
    expect(res.unknown.map((p) => p.predicate.id)).toEqual(["P-UNKNOWN"]);
  });

  it("enforces Kleene OR: PASS overrides UNKNOWN inside `any`, and all FAIL yields INELIGIBLE", () => {
    const scheme = makeSyntheticScheme({
      any: [
        makePredicate({ id: "P-UNKNOWN", fact: "age", op: "gte", value: 60 }),
        makePredicate({
          id: "P-PASS",
          fact: "is_bpl",
          op: "is_true",
          value: undefined,
        }),
      ],
    });

    const passRes = evaluateScheme({ is_bpl: true }, scheme);
    expect(passRes.verdict).toBe("ELIGIBLE");
    expect(passRes.passed.map((p) => p.predicate.id)).toEqual(["P-PASS"]);
    expect(passRes.unknown.map((p) => p.predicate.id)).toEqual(["P-UNKNOWN"]);

    const failRes = evaluateScheme({ age: 30, is_bpl: false }, scheme);
    expect(failRes.verdict).toBe("INELIGIBLE");

    const unknownRes = evaluateScheme({ age: 30 }, scheme);
    expect(unknownRes.verdict).toBe("INSUFFICIENT_INFO");
  });

  it("handles empty `all` (ELIGIBLE) and empty `any` (INELIGIBLE)", () => {
    expect(evaluateScheme({}, makeSyntheticScheme({ all: [] })).verdict).toBe(
      "ELIGIBLE"
    );
    expect(evaluateScheme({}, makeSyntheticScheme({ any: [] })).verdict).toBe(
      "INELIGIBLE"
    );
  });

  it("never throws when numeric operators receive non-number values and treats 0/false as present", () => {
    const scheme = makeSyntheticScheme({
      all: [
        makePredicate({ id: "P-NUM", fact: "age", op: "gte", value: 18 }),
        makePredicate({
          id: "P-ZERO",
          fact: "months_since_last_aid_received",
          op: "gte",
          value: 36,
        }),
      ],
    });

    // Runtime-corrupted non-number value for age
    const malformed = {
      age: "not-a-number" as unknown as number,
      months_since_last_aid_received: 0,
    };
    const res = evaluateScheme(malformed, scheme);
    expect(res.verdict).toBe("INELIGIBLE");
    expect(res.unknown.map((p) => p.predicate.id)).toEqual(["P-NUM"]);
    expect(res.failed.hardExclusions.map((p) => p.predicate.id)).toEqual([
      "P-ZERO",
    ]);
    expect(res.failed.hardExclusions[0]?.actual).toBe(0);
  });

  it("uses interval arithmetic for income bands: straddle => UNKNOWN, fully under/over => PASS/FAIL", () => {
    const sanjayGandhi = loadSchemeBySlug("sanjay-gandhi-niradhar");
    const baseFacts: UserProfileFacts = {
      state: "Maharashtra",
      disability_percentage: 50,
      receiving_other_state_pension: false,
    };

    // under_1l = [0, 100_000] straddles ₹50,000 threshold -> UNKNOWN
    const straddle = evaluateScheme(
      { ...baseFacts, income_band: "under_1l" },
      sanjayGandhi
    );
    expect(straddle.verdict).toBe("INSUFFICIENT_INFO");
    expect(straddle.unknown.map((p) => p.predicate.id)).toEqual([
      "SGN-ELIG-INCOME",
    ]);

    // 1l_2_5l = [100_001, 250_000] strictly above ₹50,000 -> FAIL
    const over = evaluateScheme(
      { ...baseFacts, income_band: "1l_2_5l" },
      sanjayGandhi
    );
    expect(over.verdict).toBe("INELIGIBLE");
    expect(over.failed.hardExclusions.map((p) => p.predicate.id)).toEqual([
      "SGN-ELIG-INCOME",
    ]);

    // under_1l <= ₹2,50,000 on Post-Matric Scholarship -> fully under -> PASS
    const scholarship = loadSchemeBySlug("post-matric-pwd-scholarship");
    const under = evaluateScheme(
      {
        occupation: "student",
        disability_percentage: 50,
        income_band: "under_1l",
      },
      scholarship
    );
    expect(under.verdict).toBe("ELIGIBLE");
  });
});

describe("evaluateScheme — curated corpus domain rules", () => {
  it("routes 40% vs 80% disability thresholds accurately (IGNDPS 79 FAIL / 80 PASS; Sanjay Gandhi 40 PASS)", () => {
    const igndps = loadSchemeBySlug("igndps-disability-pension");
    const sgn = loadSchemeBySlug("sanjay-gandhi-niradhar");

    const base: UserProfileFacts = {
      age: 45,
      state: "Maharashtra",
      is_bpl: true,
      annual_family_income_inr: 40_000,
      receiving_other_state_pension: false,
    };

    expect(
      evaluateScheme({ ...base, disability_percentage: 79 }, igndps).verdict
    ).toBe("INELIGIBLE");
    expect(
      evaluateScheme({ ...base, disability_percentage: 80 }, igndps).verdict
    ).toBe("ELIGIBLE");
    expect(
      evaluateScheme({ ...base, disability_percentage: 40 }, sgn).verdict
    ).toBe("ELIGIBLE");
    expect(
      evaluateScheme({ ...base, disability_percentage: 39 }, sgn).verdict
    ).toBe("INELIGIBLE");
  });

  it("enforces fine-print exclusions: 4-wheeler (Ladki Bahin), govt employee & IT payer (PM-KISAN), 36-month ADIP cooldown", () => {
    const ladki = loadSchemeBySlug("majhi-ladki-bahin");
    const ladkiRes = evaluateScheme(
      {
        gender: "female",
        state: "Maharashtra",
        age: 35,
        annual_family_income_inr: 150_000,
        owns_four_wheeler: true,
        is_income_tax_payer: false,
        has_govt_employee_in_family: false,
      },
      ladki
    );
    expect(ladkiRes.verdict).toBe("INELIGIBLE");
    expect(ladkiRes.failed.hardExclusions.map((p) => p.predicate.id)).toEqual([
      "MLB-EXCL-4WHEELER",
    ]);

    const pmkisan = loadSchemeBySlug("pm-kisan");
    const pmkRes = evaluateScheme(
      {
        owns_agricultural_land: true,
        is_income_tax_payer: true,
        has_govt_employee_in_family: true,
        has_aadhaar_bank_seeded: false,
      },
      pmkisan
    );
    expect(pmkRes.verdict).toBe("INELIGIBLE");
    expect(pmkRes.failed.hardExclusions.map((p) => p.predicate.id)).toEqual([
      "PMK-EXCL-TAX",
      "PMK-EXCL-GOVT-EMP",
    ]);
    expect(pmkRes.failed.fixableGaps.map((p) => p.predicate.id)).toEqual([
      "PMK-PREREQ-DBT",
    ]);

    const adip = loadSchemeBySlug("adip-assistive-devices");
    const adipBase: UserProfileFacts = {
      disability_percentage: 50,
      annual_family_income_inr: 180_000,
    };
    expect(
      evaluateScheme(
        { ...adipBase, months_since_last_aid_received: 35 },
        adip
      ).verdict
    ).toBe("INELIGIBLE");
    expect(
      evaluateScheme(
        { ...adipBase, months_since_last_aid_received: 36 },
        adip
      ).verdict
    ).toBe("ELIGIBLE");
  });

  it("separates fixable prerequisites from hard exclusions (MSRTC Bus Pass missing UDID)", () => {
    const busPass = loadSchemeBySlug("mh-pwd-bus-pass");
    const res = evaluateScheme(
      {
        state: "Maharashtra",
        disability_percentage: 60,
        has_udid_card: false,
      },
      busPass
    );
    expect(res.verdict).toBe("INELIGIBLE");
    expect(res.failed.hardExclusions).toHaveLength(0);
    expect(res.failed.fixableGaps.map((p) => p.predicate.id)).toEqual([
      "MSRTC-PREREQ-UDID",
    ]);
  });

  it("passes the Shift 03 persona-style smoke check with full citations on passed predicates", () => {
    const schemes = loadSchemeFixtures();
    const evals = evaluateSchemes(
      {
        disability_percentage: 85,
        state: "Maharashtra",
        income_band: "under_1l",
      },
      schemes
    );
    const igndps = evals.find((e) => e.slug === "igndps-disability-pension");
    expect(igndps).toBeDefined();
    expect(igndps?.verdict).toBe("INSUFFICIENT_INFO");
    expect(igndps?.passed.map((p) => p.predicate.id)).toEqual([
      "IGNDPS-ELIG-DISABILITY",
    ]);
    expect(igndps?.passed[0]?.predicate.citation.sourceUrl).toMatch(/^https:\/\//);
    expect(igndps?.unknown.map((p) => p.predicate.fact)).toEqual([
      "age",
      "age",
      "is_bpl",
    ]);
  });
});
