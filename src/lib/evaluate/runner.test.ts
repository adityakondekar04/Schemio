import { describe, expect, it, vi } from "vitest";
import {
  loadDocumentsFixture,
  loadQuestionsFixture,
  loadSchemeFixtures,
} from "@/lib/__tests__/fixtures";
import { evaluateFactBundle, runPersonaSuite } from "./runner";

vi.mock("@/lib/schemes/repository", () => ({
  getActiveSchemes: vi.fn().mockRejectedValue(new Error("offline test db")),
}));

describe("Deterministic QA runner & /api/evaluate endpoint", () => {
  const schemes = loadSchemeFixtures().filter(
    (s) => !s.tags.includes("demo-unpublished")
  );
  const docs = loadDocumentsFixture();
  const questions = loadQuestionsFixture();

  it("achieves 100% verdict accuracy, 100% citation recall, and 0 false positives across all 5 personas", () => {
    const report = runPersonaSuite(schemes, {
      today: new Date("2026-12-31T00:00:00.000Z"),
    });

    expect(report.metrics.totalPersonas).toBe(5);
    expect(report.metrics.passedPersonas).toBe(5);
    expect(report.metrics.verdictAccuracy).toBe(1);
    expect(report.metrics.citationRecall).toBe(1);
    expect(report.metrics.falsePositives).toBe(0);
    expect(report.metrics.allPassed).toBe(true);

    // Meena's fixed-deadline Post-Matric Scholarship must flag deadline risk at 10 days remaining
    const meena = report.personas.find((p) => p.id === "meena");
    expect(
      meena?.actionPlans["post-matric-pwd-scholarship"]?.deadline?.atRisk
    ).toBe(true);
  });

  it("evaluates an ad-hoc fact bundle with localized questions, categorized pivots, and action plans", () => {
    const bundle = evaluateFactBundle(
      {
        age: 20,
        gender: "female",
        state: "Maharashtra",
        annual_family_income_inr: 45_000,
        occupation: "student",
        has_disability: true,
        disability_percentage: 50,
        receiving_other_state_pension: false,
        has_aadhaar: true,
        has_udid_card: true,
        has_aadhaar_bank_seeded: true,
      },
      schemes,
      docs,
      questions,
      new Date("2026-12-27T00:00:00.000Z"),
      { language: "mr", caregiverMode: true, maxQuestions: 2 }
    );

    expect(bundle.summary.eligible).toBeGreaterThanOrEqual(3);
    expect(bundle.actionPlans["post-matric-pwd-scholarship"]).toBeDefined();
    expect(
      bundle.pivots.permanent.some((p) => p.from === "igndps-disability-pension")
    ).toBe(true);
    expect(bundle.localizedQuestions.length).toBeLessThanOrEqual(2);
  });

  it("handles GET and POST /api/evaluate requests with validation and corpus fallback", async () => {
    const { GET, POST } = await import("@/app/api/evaluate/route");

    const getRes = await GET(
      new Request("http://localhost:3000/api/evaluate?date=2026-12-31")
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.ok).toBe(true);
    expect(getBody.data.source).toBe("corpus");
    expect(getBody.data.metrics.allPassed).toBe(true);

    const badDateRes = await GET(
      new Request("http://localhost:3000/api/evaluate?date=not-a-date")
    );
    expect(badDateRes.status).toBe(400);

    const postRes = await POST(
      new Request("http://localhost:3000/api/evaluate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          facts: {
            state: "Maharashtra",
            disability_percentage: 85,
            age: 42,
            is_bpl: true,
          },
          language: "hi",
          today: "2026-12-27",
        }),
      })
    );
    expect(postRes.status).toBe(200);
    const postBody = await postRes.json();
    expect(postBody.ok).toBe(true);
    expect(postBody.data.actionPlans["igndps-disability-pension"]).toBeDefined();

    const invalidPostRes = await POST(
      new Request("http://localhost:3000/api/evaluate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          facts: { disability_percentage: 250 },
        }),
      })
    );
    expect(invalidPostRes.status).toBe(400);
  });
});
