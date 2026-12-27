import { describe, expect, it } from "vitest";
import { getDocumentDag } from "@/lib/schemes/repository";
import {
  buildVerifiedPlanAudit,
  computeFactsDigest,
  generateChecklistToken,
  isValidChecklistToken,
  resolveActiveSchemesForPlan,
  stripPiiFromFacts,
} from "./service";

describe("plan capability tokens & canonical digests", () => {
  it("generates unique 128-bit URL-safe tokens passing strict validation", () => {
    const t1 = generateChecklistToken();
    const t2 = generateChecklistToken();
    expect(t1).not.toBe(t2);
    expect(isValidChecklistToken(t1)).toBe(true);
    expect(isValidChecklistToken(t2)).toBe(true);
    expect(t1.length).toBe(22);

    expect(isValidChecklistToken("short")).toBe(false);
    expect(isValidChecklistToken("../etc/passwd")).toBe(false);
    expect(isValidChecklistToken("a".repeat(65))).toBe(false);
    expect(isValidChecklistToken("token with spaces!")).toBe(false);
  });

  it("produces identical SHA-256 digests regardless of key ordering or undefined keys", () => {
    const d1 = computeFactsDigest({
      age: 52,
      state: "Maharashtra",
      has_disability: true,
    });
    const d2 = computeFactsDigest({
      has_disability: true,
      gender: undefined,
      state: "Maharashtra",
      age: 52,
    });
    const d3 = computeFactsDigest({
      age: 53,
      state: "Maharashtra",
      has_disability: true,
    });
    expect(d1).toBe(d2);
    expect(d1).not.toBe(d3);
  });

  it("strips any accidental PII fields from capability-URL facts", () => {
    const cleaned = stripPiiFromFacts({
      age: 20,
      state: "Maharashtra",
      name: "Meena Patil",
      email: "meena@example.com",
      phone: "+919876543210",
    });
    expect(cleaned).toEqual({ age: 20, state: "Maharashtra" });
  });
});

describe("buildVerifiedPlanAudit", () => {
  it("places Step-0 UDID first for eligible PwD and flags fixed-deadline risk when slow cert exceeds daysLeft", async () => {
    const schemes = await resolveActiveSchemesForPlan();
    const docs = getDocumentDag();
    // 2027-01-01 leaves 9 days until post-matric-pwd-scholarship fixed deadline 2027-01-10
    const fixedToday = new Date("2027-01-01T00:00:00.000Z");

    const audit = buildVerifiedPlanAudit({
      approvedFacts: {
        age: 20,
        gender: "female",
        state: "Maharashtra",
        annual_family_income_inr: 45_000,
        occupation: "student",
        has_disability: true,
        disability_percentage: 50,
        receiving_other_state_pension: false,
        has_aadhaar: true,
        has_aadhaar_bank_seeded: true,
        has_udid_card: false,
        has_income_certificate: false,
        has_ration_card: false,
      },
      schemes,
      docs,
      language: "mr",
      caregiverMode: false,
      now: fixedToday,
    });

    // Every approved fact is stamped user_verified
    expect(audit.approvedFactsPayload.provenance.age?.source).toBe(
      "user_verified"
    );
    expect(audit.schemeVersions["post-matric-pwd-scholarship"]).toBe(1);

    // Scholarship should be ELIGIBLE with deadline at risk (criticalPathDays > 9)
    const scholarshipEval = audit.verdictsTrace.find(
      (v) => v.slug === "post-matric-pwd-scholarship"
    );
    expect(scholarshipEval?.verdict).toBe("ELIGIBLE");

    const scholarshipPlan = audit.actionPlans.find(
      (p) => p.slug === "post-matric-pwd-scholarship"
    );
    expect(scholarshipPlan).toBeDefined();
    expect(scholarshipPlan?.deadline?.atRisk).toBe(true);
    expect(scholarshipPlan?.deadline?.daysLeft).toBe(9);

    // Step-0 UDID card is ordered before downstream dependent docs
    const udidIdx = scholarshipPlan!.steps.findIndex(
      (s) => s.docId === "udid_card"
    );
    expect(udidIdx).toBeGreaterThanOrEqual(0);
    expect(scholarshipPlan!.steps[udidIdx]?.isStepZero).toBe(true);
    expect(
      scholarshipPlan!.steps.findIndex((s) => s.docId === "submit_application")
    ).toBe(scholarshipPlan!.steps.length - 1);

    // IGNDPS is INELIGIBLE (50% < 80%) so it should NOT receive an action plan
    const igndpsEval = audit.verdictsTrace.find(
      (v) => v.slug === "igndps-disability-pension"
    );
    expect(igndpsEval?.verdict).toBe("INELIGIBLE");
    expect(
      audit.actionPlans.some((p) => p.slug === "igndps-disability-pension")
    ).toBe(false);
  });
});
