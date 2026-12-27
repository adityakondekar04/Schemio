import { describe, expect, it } from "vitest";
import type { SchemeEvaluation } from "@/lib/engine";
import {
  canProceedToReview,
  computeVerdictCounts,
  countVerdictChanges,
  formatFactsSummaryList,
  formatRestoredMessageContent,
  groupHistoryByDate,
  shouldAcceptResponse,
  sortSchemesByVerdict,
} from "./copilot-state";

function makeEval(
  slug: string,
  verdict: SchemeEvaluation["verdict"]
): SchemeEvaluation {
  return {
    slug,
    version: 1,
    verdict,
    passed: [],
    failed: {
      hardExclusions: [],
      fixableGaps: [],
    },
    unknown: [],
  };
}

describe("copilot-state helpers", () => {
  it("computes verdict counts and sorts ELIGIBLE → INSUFFICIENT_INFO → INELIGIBLE", () => {
    const input = [
      makeEval("z-ineligible", "INELIGIBLE"),
      makeEval("b-unknown", "INSUFFICIENT_INFO"),
      makeEval("c-eligible", "ELIGIBLE"),
      makeEval("a-eligible", "ELIGIBLE"),
    ];

    expect(computeVerdictCounts(input)).toEqual({
      eligible: 2,
      needsInfo: 1,
      ineligible: 1,
    });

    const sorted = sortSchemesByVerdict(input).map((s) => s.slug);
    expect(sorted).toEqual([
      "a-eligible",
      "c-eligible",
      "b-unknown",
      "z-ineligible",
    ]);
  });

  it("counts changed verdicts accurately for the mobile Results tab badge", () => {
    const prev = [
      makeEval("pm-kisan", "INSUFFICIENT_INFO"),
      makeEval("udid-card", "ELIGIBLE"),
    ];
    const next = [
      makeEval("pm-kisan", "ELIGIBLE"),
      makeEval("udid-card", "ELIGIBLE"),
      makeEval("igndps-disability-pension", "INELIGIBLE"),
    ];
    expect(countVerdictChanges(prev, next)).toBe(2);
    expect(countVerdictChanges(next, next)).toBe(0);
    expect(countVerdictChanges([], next)).toBe(3);
  });

  it("guards against stale out-of-order responses", () => {
    expect(shouldAcceptResponse(3, 3)).toBe(true);
    expect(shouldAcceptResponse(2, 3)).toBe(false);
  });

  it("formats extracted facts cleanly in EN, HI, and MR", () => {
    expect(
      formatFactsSummaryList("en", {
        age: 62,
        disability_percentage: 80,
        owns_four_wheeler: false,
      })
    ).toBe("Age 62, Disability % 80%, Owns four-wheeler No");

    expect(
      formatFactsSummaryList("hi", {
        age: 40,
        has_disability: true,
      })
    ).toBe("आयु 40, दिव्यांगता हाँ");
  });

  it("enables review CTA when readyForReview is true or any scheme is ELIGIBLE", () => {
    expect(canProceedToReview(false, [makeEval("a", "INSUFFICIENT_INFO")])).toBe(
      false
    );
    expect(canProceedToReview(true, [])).toBe(true);
    expect(canProceedToReview(false, [makeEval("a", "ELIGIBLE")])).toBe(true);
  });

  it("groups chat history sessions into today, yesterday, and earlier", () => {
    const now = new Date("2026-12-27T15:00:00.000Z");
    const mk = (id: string, updatedAt: string) => ({
      id,
      title: id,
      language: "en" as const,
      caregiverMode: false,
      status: "active",
      factsCount: 2,
      messageCount: 4,
      eligibleCount: 1,
      needsInfoCount: 1,
      createdAt: updatedAt,
      updatedAt,
    });
    const groups = groupHistoryByDate(
      [
        mk("t1", "2026-12-27T10:00:00.000Z"),
        mk("y1", "2026-12-26T18:00:00.000Z"),
        mk("e1", "2026-12-20T09:00:00.000Z"),
      ],
      now
    );
    expect(groups.map((g) => g.key)).toEqual(["today", "yesterday", "earlier"]);
    expect(groups[0]?.items[0]?.id).toBe("t1");
  });

  it("cleans legacy [Updated facts: ...] user messages on session restore", () => {
    expect(
      formatRestoredMessageContent("en", "[Updated facts: disability_percentage, age]")
    ).toBe("Disability %, Age");
    expect(formatRestoredMessageContent("en", "80% or more")).toBe("80% or more");
  });
});
