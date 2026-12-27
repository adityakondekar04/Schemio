import { describe, expect, it } from "vitest";
import {
  deepFreeze,
  loadDocumentsFixture,
  loadSchemeBySlug,
} from "@/lib/__tests__/fixtures";
import type { DocumentsMap } from "@/lib/types/documents";
import { buildActionPlan, PlannerError } from "./planner";

describe("buildActionPlan — Document DAG, Critical Path & Deadlines", () => {
  const docs = loadDocumentsFixture();

  it("places Step-0 prerequisites (Aadhaar-Bank seeding & UDID) ahead of regular certificates and appends Submit application", () => {
    const sgn = loadSchemeBySlug("sanjay-gandhi-niradhar");
    const plan = buildActionPlan(
      deepFreeze(sgn),
      deepFreeze({ has_aadhaar: true, has_udid_card: false }),
      deepFreeze(docs),
      new Date("2026-12-27T00:00:00.000Z")
    );

    const ids = plan.steps.map((s) => s.docId);
    expect(ids[0]).toBe("aadhaar_card");
    expect(plan.steps[0]?.status).toBe("completed");

    // Step-0 aadhaar_bank_seeding must immediately follow completed aadhaar_card
    expect(ids[1]).toBe("aadhaar_bank_seeding");
    expect(plan.steps[1]?.isStepZero).toBe(true);

    // UDID must appear after its prerequisite disability_assessment and before regular certificates
    expect(ids.indexOf("disability_assessment")).toBeLessThan(
      ids.indexOf("udid_card")
    );
    expect(ids.indexOf("udid_card")).toBeLessThan(ids.indexOf("income_certificate"));
    expect(ids[ids.length - 1]).toBe("submit_application");
    expect(plan.steps[plan.steps.length - 1]?.name).toBe("Submit application");
  });

  it("marks already-owned documents as completed and excludes them from pending critical path", () => {
    const scholarship = loadSchemeBySlug("post-matric-pwd-scholarship");
    // Only income_certificate (15d) and bonafide_certificate (3d) are pending
    const plan = buildActionPlan(
      scholarship,
      {
        has_aadhaar: true,
        has_udid_card: true,
        has_aadhaar_bank_seeded: true,
        has_ration_card: true,
        has_income_certificate: false,
      },
      docs,
      new Date("2026-12-20T00:00:00.000Z")
    );

    const byId = new Map(plan.steps.map((s) => [s.docId, s]));
    expect(byId.get("aadhaar_card")?.status).toBe("completed");
    expect(byId.get("udid_card")?.status).toBe("completed");
    expect(byId.get("aadhaar_bank_seeding")?.status).toBe("completed");
    expect(byId.get("ration_card")?.status).toBe("completed");
    expect(byId.get("income_certificate")?.status).toBe("pending");
    expect(byId.get("bonafide_certificate")?.status).toBe("pending");

    // Longest pending chain is income_certificate (15 days)
    expect(plan.criticalPathDays).toBe(15);
  });

  it("computes transitive critical-path DP sum across chained prerequisites", () => {
    const sgn = loadSchemeBySlug("sanjay-gandhi-niradhar");
    // Missing UDID (21d) + disability_assessment (14d) => 35d chain
    // Missing income_certificate (15d) + ration_card (15d) => 30d chain
    const plan = buildActionPlan(
      sgn,
      { has_aadhaar: true },
      docs,
      new Date("2026-12-27T00:00:00.000Z")
    );

    expect(plan.criticalPathDays).toBe(35);
  });

  it("flags deadline at risk (15-day income cert vs 10-day deadline) and computes backward startByDate", () => {
    const scholarship = loadSchemeBySlug("post-matric-pwd-scholarship");
    // Fixed deadline in fixture is 2027-01-10
    const facts = {
      has_aadhaar: true,
      has_udid_card: true,
      has_aadhaar_bank_seeded: true,
      has_ration_card: true,
      has_income_certificate: false,
    };

    // 10 days before 2027-01-10 => 2026-12-31 -> 15d > 10d => atRisk = true
    const atRiskPlan = buildActionPlan(
      scholarship,
      facts,
      docs,
      new Date("2026-12-31T00:00:00.000Z")
    );
    expect(atRiskPlan.criticalPathDays).toBe(15);
    expect(atRiskPlan.deadline).toEqual({
      date: "2027-01-10",
      daysLeft: 10,
      atRisk: true,
    });

    const incomeStep = atRiskPlan.steps.find(
      (s) => s.docId === "income_certificate"
    );
    // 2027-01-10 minus 15 days = 2026-12-26
    expect(incomeStep?.startByDate).toBe("2026-12-26");

    // 20 days before 2027-01-10 => 2026-12-21 -> 15d <= 20d => atRisk = false
    const safePlan = buildActionPlan(
      scholarship,
      facts,
      docs,
      new Date("2026-12-21T00:00:00.000Z")
    );
    expect(safePlan.deadline).toEqual({
      date: "2027-01-10",
      daysLeft: 20,
      atRisk: false,
    });
  });

  it("tallies tripSummary accurately (online_only -> online; hybrid & in_person_required -> visits)", () => {
    const scholarship = loadSchemeBySlug("post-matric-pwd-scholarship");
    // Pending steps:
    // - income_certificate (online_only) -> online
    // - bonafide_certificate (in_person_required) -> visit
    // - submit_application (scholarship.applicationMode = online_only) -> online
    const plan = buildActionPlan(
      scholarship,
      {
        has_aadhaar: true,
        has_udid_card: true,
        has_aadhaar_bank_seeded: true,
        has_ration_card: true,
        has_income_certificate: false,
      },
      docs,
      new Date("2026-12-20T00:00:00.000Z")
    );

    expect(plan.tripSummary).toEqual({ online: 2, visits: 1 });

    // Hybrid scheme submission + hybrid UDID counts hybrid as visits
    const busPass = loadSchemeBySlug("mh-pwd-bus-pass");
    // Pending: disability_assessment (in_person), udid_card (hybrid), submit_application (hybrid) => 3 visits, 0 online
    const busPlan = buildActionPlan(
      busPass,
      { has_aadhaar: true, has_udid_card: false },
      docs,
      new Date("2026-12-27T00:00:00.000Z")
    );
    expect(busPlan.tripSummary).toEqual({ online: 0, visits: 3 });
  });

  it("throws a descriptive PlannerError on cycles or unknown document references", () => {
    const cyclicDocs: DocumentsMap = {
      doc_a: {
        id: "doc_a",
        name: "Doc A",
        factKey: "has_aadhaar",
        prerequisites: ["doc_b"],
        estimatedDays: 5,
        mode: "online_only",
        modeLabel: "Online",
        portalUrl: "https://example.gov.in",
        isStepZero: false,
      },
      doc_b: {
        id: "doc_b",
        name: "Doc B",
        factKey: "has_ration_card",
        prerequisites: ["doc_a"],
        estimatedDays: 5,
        mode: "online_only",
        modeLabel: "Online",
        portalUrl: "https://example.gov.in",
        isStepZero: false,
      },
    };

    const scheme = {
      ...loadSchemeBySlug("udid-card"),
      requiredDocuments: ["doc_a"],
    };

    expect(() =>
      buildActionPlan(scheme, {}, cyclicDocs, new Date("2026-12-27T00:00:00.000Z"))
    ).toThrowError(PlannerError);
    expect(() =>
      buildActionPlan(scheme, {}, cyclicDocs, new Date("2026-12-27T00:00:00.000Z"))
    ).toThrow(/Cycle detected/i);

    const missingScheme = {
      ...loadSchemeBySlug("udid-card"),
      requiredDocuments: ["nonexistent_doc"],
    };
    expect(() =>
      buildActionPlan(
        missingScheme,
        {},
        docs,
        new Date("2026-12-27T00:00:00.000Z")
      )
    ).toThrow(/Unknown document id/i);
  });
});
