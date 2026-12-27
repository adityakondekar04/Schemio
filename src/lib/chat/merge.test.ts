import { describe, expect, it } from "vitest";
import type { SchemeEvaluation } from "@/lib/engine";
import { computeReadyForReview, mergeFacts } from "./merge";
import {
  getSessionStarter,
  hydrateChatState,
  MAX_CHAT_MESSAGES,
  seedFactsFromUserProfile,
  trimMessages,
  type ChatMessage,
  type ChatState,
} from "./state";

function makeBaseState(): ChatState {
  return {
    facts: {},
    provenance: {},
    messages: [],
    asked: [],
    language: "en",
    caregiverMode: false,
  };
}

describe("mergeFacts — provenance precedence lattice", () => {
  it("enforces user_verified > chip_selected > llm_extracted and never overwrites higher precedence", () => {
    const t1 = "2026-12-27T06:00:00.000Z";
    const t2 = "2026-12-27T06:01:00.000Z";
    const t3 = "2026-12-27T06:02:00.000Z";

    // 1. LLM extracts disability_percentage = 40
    const step1 = mergeFacts(
      makeBaseState(),
      { disability_percentage: 40, state: "Maharashtra" },
      "llm_extracted",
      {
        evidence: { disability_percentage: "40%", state: "Maharashtra" },
        confidence: { disability_percentage: 0.85, state: 0.99 },
        updatedAt: t1,
      }
    );
    expect(step1.nextState.facts.disability_percentage).toBe(40);
    expect(step1.nextState.provenance.disability_percentage?.source).toBe(
      "llm_extracted"
    );

    // 2. User taps chip for disability_percentage = 80 -> overrides LLM
    const step2 = mergeFacts(
      step1.nextState,
      { disability_percentage: 80 },
      "chip_selected",
      { updatedAt: t2 }
    );
    expect(step2.nextState.facts.disability_percentage).toBe(80);
    expect(step2.nextState.provenance.disability_percentage?.source).toBe(
      "chip_selected"
    );

    // 3. Later LLM turn guesses disability_percentage = 50 -> REJECTED by precedence
    const step3 = mergeFacts(
      step2.nextState,
      { disability_percentage: 50, age: 45 },
      "llm_extracted",
      {
        evidence: { disability_percentage: "50%", age: "45" },
        updatedAt: t3,
      }
    );
    expect(step3.nextState.facts.disability_percentage).toBe(80);
    expect(step3.nextState.facts.age).toBe(45);
    expect(step3.rejectedByPrecedence).toEqual(["disability_percentage"]);
    expect(step3.appliedFacts).toEqual({ age: 45 });

    // 4. User verifies disability_percentage = 85 -> overrides chip_selected
    const step4 = mergeFacts(
      step3.nextState,
      { disability_percentage: 85 },
      "user_verified",
      { updatedAt: t3 }
    );
    expect(step4.nextState.facts.disability_percentage).toBe(85);
    expect(step4.nextState.provenance.disability_percentage?.source).toBe(
      "user_verified"
    );

    // 5. Subsequent chip tap cannot downgrade user_verified
    const step5 = mergeFacts(
      step4.nextState,
      { disability_percentage: 60 },
      "chip_selected",
      { updatedAt: t3 }
    );
    expect(step5.nextState.facts.disability_percentage).toBe(85);
    expect(step5.rejectedByPrecedence).toEqual(["disability_percentage"]);
  });

  it("seeds signed-in profile facts as user_verified so LLM cannot overwrite them", () => {
    const seeded = seedFactsFromUserProfile(
      {
        name: "Ramesh",
        language: "en",
        role: "self",
        age: 52,
        state: "Maharashtra",
        hasDisability: true,
        disabilityTier: "80",
      },
      "2026-12-27T06:00:00.000Z"
    );

    expect(seeded.facts.age).toBe(52);
    expect(seeded.provenance.age?.source).toBe("user_verified");

    const base: ChatState = {
      ...makeBaseState(),
      facts: seeded.facts,
      provenance: seeded.provenance,
    };

    const merged = mergeFacts(base, { age: 30 }, "llm_extracted");
    expect(merged.nextState.facts.age).toBe(52);
    expect(merged.rejectedByPrecedence).toEqual(["age"]);
  });
});

describe("Chat state helpers & readyForReview", () => {
  it("caps messages at MAX_CHAT_MESSAGES (30) keeping the most recent turns", () => {
    const msgs: ChatMessage[] = Array.from({ length: 42 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `msg-${i}`,
      timestamp: "2026-12-27T06:00:00.000Z",
    }));

    const trimmed = trimMessages(msgs);
    expect(trimmed).toHaveLength(MAX_CHAT_MESSAGES);
    expect(trimmed[0]?.content).toBe("msg-12");
    expect(trimmed[trimmed.length - 1]?.content).toBe("msg-41");
  });

  it("computes readyForReview accurately for all 3 exit conditions", () => {
    const makeEval = (
      verdict: SchemeEvaluation["verdict"]
    ): SchemeEvaluation => ({
      slug: "s1",
      version: 1,
      verdict,
      passed: [],
      failed: { hardExclusions: [], fixableGaps: [] },
      unknown: [],
    });

    // No INSUFFICIENT_INFO -> ready
    expect(computeReadyForReview([makeEval("ELIGIBLE")], [], false)).toBe(true);
    // Still INSUFFICIENT_INFO and < 3 questions asked -> not ready
    expect(
      computeReadyForReview([makeEval("INSUFFICIENT_INFO")], ["age"], false)
    ).toBe(false);
    // 3+ questions asked -> ready
    expect(
      computeReadyForReview(
        [makeEval("INSUFFICIENT_INFO")],
        ["age", "state", "disability_percentage"],
        false
      )
    ).toBe(true);
    // >= 1 ELIGIBLE + user requested review -> ready
    expect(
      computeReadyForReview(
        [makeEval("ELIGIBLE"), makeEval("INSUFFICIENT_INFO")],
        [],
        true
      )
    ).toBe(true);
  });

  it("hydrates JSONB rows safely and serves localized EN/HI/MR starter chips", () => {
    const hydrated = hydrateChatState({
      language: "mr",
      caregiverMode: true,
      factsJson: { age: 62, state: "Maharashtra" },
      provenanceJson: {
        age: {
          value: 62,
          source: "user_verified",
          updatedAt: "2026-12-27T06:00:00.000Z",
        },
      },
      messagesJson: [
        { role: "user", content: "hi", timestamp: "2026-12-27T06:00:00.000Z" },
      ],
      evaluationSnapshotJson: { asked: ["disability_percentage", "invalid_key"] },
    });

    expect(hydrated.language).toBe("mr");
    expect(hydrated.caregiverMode).toBe(true);
    expect(hydrated.asked).toEqual(["disability_percentage"]);

    const mrCaregiver = getSessionStarter("mr", true);
    expect(mrCaregiver.initialPrompt.length).toBeGreaterThan(10);
    expect(mrCaregiver.quickChips.length).toBeGreaterThanOrEqual(2);
  });
});
