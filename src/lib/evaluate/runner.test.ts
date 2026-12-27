import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  loadDocumentsFixture,
  loadQuestionsFixture,
  loadSchemeFixtures,
} from "@/lib/__tests__/fixtures";
import {
  DEFAULT_EVALUATE_DATE,
  evaluateFactBundle,
  runEvaluation,
  runPersonaSuite,
} from "./runner";

vi.mock("@/lib/schemes/repository", () => ({
  getActiveSchemes: vi.fn().mockRejectedValue(new Error("offline test db")),
}));

describe("Deterministic QA runner & /api/evaluate endpoint", () => {
  const schemes = loadSchemeFixtures().filter(
    (s) => !s.tags.includes("demo-unpublished")
  );
  const docs = loadDocumentsFixture();
  const questions = loadQuestionsFixture();

  it("achieves 5/5 personas passed, 100% citation coverage, avgQuestions <= 3, and 0 false positives", async () => {
    const report = await runEvaluation({
      schemes,
      today: DEFAULT_EVALUATE_DATE,
    });

    expect(report.total).toBe(5);
    expect(report.passed).toBe(5);
    expect(report.assertionsPassed).toBe(report.assertionsTotal);
    expect(report.citationCoveragePct).toBe(100);
    expect(report.avgQuestions).toBeLessThanOrEqual(3);

    const suite = runPersonaSuite(schemes, {
      today: DEFAULT_EVALUATE_DATE,
    });
    expect(suite.metrics.verdictAccuracy).toBe(1);
    expect(suite.metrics.citationRecall).toBe(1);
    expect(suite.metrics.falsePositives).toBe(0);
    expect(suite.metrics.allPassed).toBe(true);

    // Determinism & zero AI fields checked per persona
    for (const r of report.results) {
      expect(r.trace.deterministicMatch).toBe(true);
      expect(r.trace.zeroAiFields).toBe(true);
      expect(r.questionsAsked).toBeLessThanOrEqual(r.maxQuestions);
    }

    // Meena's fixed-deadline Post-Matric Scholarship must flag deadline risk at 10 days remaining
    const meena = report.results.find((p) => p.personaId === "meena");
    const pmsPlan = meena?.plans.find(
      (pl) => pl.slug === "post-matric-pwd-scholarship"
    );
    expect(pmsPlan?.deadline?.atRisk).toBe(true);
  });

  it("catches a broken scheme rule visibly in assertions", async () => {
    const tampered = structuredClone(schemes);
    const mlb = tampered.find((s) => s.slug === "majhi-ladki-bahin");
    expect(mlb).toBeDefined();
    // Deliberately drop the 4-wheeler exclusion clause to prove the QA suite catches regressions
    if (mlb && "all" in mlb.rules) {
      mlb.rules.all = mlb.rules.all.filter(
        (e) => !("id" in e && e.id === "MLB-EXCL-4WHEELER")
      );
    }

    const report = await runEvaluation({
      schemes: tampered,
      today: DEFAULT_EVALUATE_DATE,
    });
    const sunita = report.results.find((p) => p.personaId === "sunita");
    expect(sunita?.passed).toBe(false);
    expect(
      sunita?.assertions.some(
        (a) => a.id === "cite:MLB-EXCL-4WHEELER" && a.pass === false
      )
    ).toBe(true);
  });

  it("has zero imports from AI, Twilio, or Next.js modules (purity guard)", () => {
    const runnerPath = path.resolve(process.cwd(), "src/lib/evaluate/runner.ts");
    const source = readFileSync(runnerPath, "utf8");
    expect(source).not.toMatch(/from\s+["']@\/lib\/ai/);
    expect(source).not.toMatch(/from\s+["']twilio/);
    expect(source).not.toMatch(/from\s+["']next/);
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

  it("handles GET (?date, ?persona) and POST /api/evaluate requests with validation and corpus fallback", async () => {
    const { GET, POST } = await import("@/app/api/evaluate/route");

    const getRes = await GET(
      new Request("http://localhost:3000/api/evaluate?date=2026-12-31")
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.ok).toBe(true);
    expect(getBody.data.source).toBe("corpus");
    expect(getBody.data.passed).toBe(5);
    expect(getBody.data.total).toBe(5);
    expect(getBody.data.metrics.allPassed).toBe(true);

    const singleRes = await GET(
      new Request("http://localhost:3000/api/evaluate?persona=meena")
    );
    expect(singleRes.status).toBe(200);
    const singleBody = await singleRes.json();
    expect(singleBody.data.total).toBe(1);
    expect(singleBody.data.results[0].personaId).toBe("meena");

    const missingPersonaRes = await GET(
      new Request("http://localhost:3000/api/evaluate?persona=does-not-exist")
    );
    expect(missingPersonaRes.status).toBe(404);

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
