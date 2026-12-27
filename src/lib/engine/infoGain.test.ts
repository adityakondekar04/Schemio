import { describe, expect, it, vi } from "vitest";
import {
  loadQuestionsFixture,
  loadSchemeFixtures,
} from "@/lib/__tests__/fixtures";
import type { QuestionsMap } from "@/lib/types/questions";
import { evaluateSchemes } from "./evaluator";
import { formatQuestionForDisplay, selectNextQuestions } from "./infoGain";
import type { SchemeEvaluation } from "./types";

describe("selectNextQuestions — Info-Gain Question Selector", () => {
  const schemes = loadSchemeFixtures();
  const questions = loadQuestionsFixture();

  it("picks the highest-impact fact first (disability_percentage dominates for empty/minimal Maharashtra profile)", () => {
    const evals = evaluateSchemes({ state: "Maharashtra" }, schemes);
    const next = selectNextQuestions(evals, schemes, questions, { max: 3 });

    expect(next.length).toBeGreaterThan(0);
    expect(next.length).toBeLessThanOrEqual(3);
    expect(next[0]?.fact).toBe("disability_percentage");
    expect(next[0]?.blockedSchemes).toContain("igndps-disability-pension");
    expect(next[0]?.blockedSchemes).toContain("sanjay-gandhi-niradhar");
    expect(next[0]?.blockedSchemes).toContain("adip-assistive-devices");
  });

  it("never repeats facts already listed in `asked`", () => {
    const evals = evaluateSchemes({ state: "Maharashtra" }, schemes);
    const firstBatch = selectNextQuestions(evals, schemes, questions, {
      max: 2,
    });
    const firstFact = firstBatch[0]!.fact;

    const secondBatch = selectNextQuestions(evals, schemes, questions, {
      max: 3,
      asked: [firstFact],
    });

    expect(secondBatch.map((q) => q.fact)).not.toContain(firstFact);
    expect(new Set(secondBatch.map((q) => q.fact)).size).toBe(
      secondBatch.length
    );
  });

  it("applies deterministic tie-breaking (score DESC, fact name ASC) and 1-away bonus", () => {
    const mockPred = (fact: "age" | "state" | "owns_four_wheeler") => ({
      predicate: {
        id: `P-${fact}`,
        fact,
        op: "eq" as const,
        value: "x",
        kind: "eligibility" as const,
        citation: {
          clauseId: "C1",
          summary: "s",
          sourceTitle: "t",
          sourceUrl: "https://example.gov.in",
          verifiedDate: "2026-12-27",
        },
      },
      result: "UNKNOWN" as const,
    });

    // Two schemes: scheme-a has two unknown facts (age, state) => equal score (3 each),
    // so ASCII tie-break picks "age" before "state".
    const tieEvals: SchemeEvaluation[] = [
      {
        slug: "udid-card",
        version: 1,
        verdict: "INSUFFICIENT_INFO",
        passed: [],
        failed: { hardExclusions: [], fixableGaps: [] },
        unknown: [mockPred("state"), mockPred("age")],
      },
    ];

    const tied = selectNextQuestions(tieEvals, schemes, questions, { max: 3 });
    expect(tied.map((q) => q.fact)).toEqual(["age", "state"]);
    expect(tied[0]?.score).toBe(3);
    expect(tied[1]?.score).toBe(3);

    // Adding a scheme blocked SOLELY by `state` gives `state` both +3 (second scheme) and +1 (1-away unlock)
    // while `owns_four_wheeler` gets +3 (1 scheme) +2 (high-freq exclusion) +1 (1-away) = 6
    const bonusEvals: SchemeEvaluation[] = [
      ...tieEvals,
      {
        slug: "majhi-ladki-bahin",
        version: 1,
        verdict: "INSUFFICIENT_INFO",
        passed: [],
        failed: { hardExclusions: [], fixableGaps: [] },
        unknown: [mockPred("owns_four_wheeler")],
      },
    ];

    const ranked = selectNextQuestions(bonusEvals, schemes, questions, {
      max: 3,
    });
    expect(ranked[0]?.fact).toBe("owns_four_wheeler");
    expect(ranked[0]?.score).toBe(6);
    expect(ranked[0]?.blockedSchemes).toEqual(["majhi-ladki-bahin"]);
  });

  it("skips facts missing from questions.json with a dev warning and never crashes", () => {
    const evals = evaluateSchemes(
      {
        disability_percentage: 85,
        age: 40,
      },
      schemes
    );
    const partialQuestions: QuestionsMap = {
      age: questions.age!,
    };
    const missingFacts: string[] = [];
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const selected = selectNextQuestions(evals, schemes, partialQuestions, {
      max: 3,
      onMissingQuestion: (fact) => missingFacts.push(fact),
    });

    expect(Array.isArray(selected)).toBe(true);
    expect(missingFacts.length).toBeGreaterThan(0);
    warnSpy.mockRestore();
  });

  it("formats localized EN/HI/MR prompts, caregiver phrasing, and Why I'm asking tags", () => {
    const evals = evaluateSchemes({ state: "Maharashtra" }, schemes);
    const [top] = selectNextQuestions(evals, schemes, questions, { max: 1 });
    expect(top).toBeDefined();

    const enSelf = formatQuestionForDisplay(top!, schemes, {
      language: "en",
      caregiverMode: false,
    });
    const mrCaregiver = formatQuestionForDisplay(top!, schemes, {
      language: "mr",
      caregiverMode: true,
    });

    expect(enSelf.whyText).not.toContain("{schemes}");
    expect(enSelf.whyText).toContain("IGNDPS");
    expect(mrCaregiver.prompt).toBe(top!.question.caregiverPrompt.mr);
    expect(mrCaregiver.whyText).not.toContain("{schemes}");
    expect(mrCaregiver.chips.length).toBeGreaterThan(0);
  });
});
