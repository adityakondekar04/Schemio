import { describe, expect, it } from "vitest";
import { loadSchemeFixtures } from "@/lib/__tests__/fixtures";
import { evaluateSchemes } from "./evaluator";
import { categorizePivots, findPivots } from "./pivots";

describe("findPivots & categorizePivots — Alternative Scheme Routing", () => {
  const schemes = loadSchemeFixtures();

  it("pivots IGNDPS at 50% disability to Sanjay Gandhi Niradhar and excludes ineligible alternatives", () => {
    const evals = evaluateSchemes(
      {
        age: 30,
        gender: "female",
        state: "Maharashtra",
        annual_family_income_inr: 45_000,
        is_bpl: true,
        occupation: "student",
        has_disability: true,
        disability_percentage: 50,
        receiving_other_state_pension: false,
        has_udid_card: true,
      },
      schemes
    );

    const pivots = findPivots(evals, schemes);
    const igndpsPivot = pivots.find(
      (p) => p.from === "igndps-disability-pension"
    );

    expect(igndpsPivot).toBeDefined();
    expect(igndpsPivot?.reason.predicate.id).toBe("IGNDPS-ELIG-DISABILITY");
    expect(igndpsPivot?.reason.predicate.citation.sourceUrl).toMatch(/^https:\/\//);

    const altSlugs = igndpsPivot?.alternatives.map((a) => a.slug) ?? [];
    expect(altSlugs).toContain("sanjay-gandhi-niradhar");
    // ELIGIBLE alternative (sanjay-gandhi-niradhar) must rank ahead of INSUFFICIENT_INFO (adip)
    expect(igndpsPivot?.alternatives[0]).toEqual({
      slug: "sanjay-gandhi-niradhar",
      verdict: "ELIGIBLE",
    });
    // nhfdc-divyangjan-loan is INELIGIBLE for occupation="student" so it must be excluded
    expect(altSlugs).not.toContain("nhfdc-divyangjan-loan");
  });

  it("separates fixable-now prerequisites (missing UDID on MSRTC Bus Pass) from permanent exclusions", () => {
    const evals = evaluateSchemes(
      {
        age: 52,
        gender: "male",
        state: "Maharashtra",
        annual_family_income_inr: 36_000,
        is_bpl: true,
        occupation: "unemployed",
        has_disability: true,
        disability_percentage: 60,
        receiving_other_state_pension: false,
        has_aadhaar: true,
        has_udid_card: false,
      },
      schemes
    );

    const categorized = categorizePivots(evals, schemes);

    const busPassFixable = categorized.fixableNow.find(
      (p) => p.from === "mh-pwd-bus-pass"
    );
    expect(busPassFixable).toBeDefined();
    expect(busPassFixable?.fixableNow[0]?.predicate.id).toBe(
      "MSRTC-PREREQ-UDID"
    );
    expect(busPassFixable?.fixableNow[0]?.predicate.fixHint).toBeTruthy();
    expect(busPassFixable?.alternatives.map((a) => a.slug)).toContain(
      "udid-card"
    );

    const igndpsPermanent = categorized.permanent.find(
      (p) => p.from === "igndps-disability-pension"
    );
    expect(igndpsPermanent).toBeDefined();
    expect(igndpsPermanent?.permanentBlocks[0]?.predicate.id).toBe(
      "IGNDPS-ELIG-DISABILITY"
    );
    expect(
      categorized.fixableNow.some((p) => p.from === "igndps-disability-pension")
    ).toBe(false);
  });
});
