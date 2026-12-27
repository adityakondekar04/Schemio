import { describe, expect, it } from "vitest";
import {
  describeAllowedFactsForPrompt,
  isEvidenceSubstring,
  normalizeDevanagariDigits,
  sanitizeExtraction,
} from "./extraction-schema";

describe("extraction-schema & deterministic anti-hallucination guards", () => {
  it("normalizes Devanagari digits and verifies case/whitespace-insensitive evidence substrings", () => {
    expect(normalizeDevanagariDigits("वय ६२ आणि ८०%")).toBe("वय 62 आणि 80%");
    expect(
      isEvidenceSubstring(
        "My father is   62  years old in Pune",
        "62 years old"
      )
    ).toBe(true);
    expect(
      isEvidenceSubstring("मेरे पिताजी ६२ साल के हैं", "62 साल")
    ).toBe(true);
    expect(
      isEvidenceSubstring("I live in Pune", "owns four wheeler")
    ).toBe(false);
  });

  it("drops out-of-range values (age 400) while preserving valid sibling facts", () => {
    const msg = "My age is 400 and I live in Maharashtra";
    const result = sanitizeExtraction(
      {
        facts: {
          age: 400,
          state: "Maharashtra",
          unknown_hallucinated_key: "foo",
        },
        evidence: {
          age: "age is 400",
          state: "Maharashtra",
          unknown_hallucinated_key: "foo",
        },
        confidence: {
          age: 0.9,
          state: 0.95,
        },
      },
      msg
    );

    expect(result.facts.age).toBeUndefined();
    expect(result.facts.state).toBe("Maharashtra");
    expect(result.dropped.map((d) => `${d.fact}:${d.reason}`)).toEqual([
      "age:range_or_type_invalid",
      "unknown_hallucinated_key:unknown_fact_key",
    ]);
  });

  it("blocks hallucinated facts whose evidence quote is missing or not a substring of userMessage", () => {
    const msg = "I am a 22 year old student in Pune";
    const result = sanitizeExtraction(
      {
        facts: {
          age: 22,
          owns_four_wheeler: true,
          is_bpl: true,
        },
        evidence: {
          age: "22 year old",
          owns_four_wheeler: "has a Honda car",
          // is_bpl has no evidence quote
        },
        confidence: {
          age: 0.95,
          owns_four_wheeler: 0.9,
          is_bpl: 0.9,
        },
      },
      msg
    );

    expect(result.facts).toEqual({ age: 22 });
    expect(result.dropped.map((d) => `${d.fact}:${d.reason}`)).toEqual([
      "owns_four_wheeler:hallucinated_evidence",
      "is_bpl:missing_evidence",
    ]);
  });

  it("routes low-confidence (< 0.5) numeric facts into needsConfirmation instead of storing silently", () => {
    const msg = "family income around maybe 2 lakh and disability 50%";
    const result = sanitizeExtraction(
      {
        facts: {
          annual_family_income_inr: 200_000,
          disability_percentage: 50,
        },
        evidence: {
          annual_family_income_inr: "maybe 2 lakh",
          disability_percentage: "disability 50%",
        },
        confidence: {
          annual_family_income_inr: 0.35,
          disability_percentage: 0.92,
        },
      },
      msg
    );

    expect(result.facts).toEqual({ disability_percentage: 50 });
    expect(result.needsConfirmation).toEqual([
      {
        fact: "annual_family_income_inr",
        value: 200_000,
        confidence: 0.35,
        evidenceQuote: "maybe 2 lakh",
      },
    ]);
  });

  it("generates the allowed facts prompt specification directly from UserProfileFactsSchema", () => {
    const spec = describeAllowedFactsForPrompt();
    expect(spec).toContain("- age: number");
    expect(spec).toContain("- disability_percentage: number");
    expect(spec).toContain("- owns_four_wheeler: boolean");
    expect(spec).toContain('"self_employed"');
    expect(spec).toContain('"locomotor"');
  });
});
