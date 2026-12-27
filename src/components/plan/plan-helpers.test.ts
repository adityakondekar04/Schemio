import { describe, expect, it } from "vitest";
import type { ActionPlan, SchemeEvaluation } from "@/lib/engine/types";
import type { VerifiedPlanSchemeSummary } from "@/lib/plan/types";
import {
  formatShortDate,
  getLocalizedSchemeName,
  getPlanProgressStorageKey,
  makeStepCheckKey,
  partitionPlanSchemes,
} from "./plan-helpers";

describe("plan-helpers", () => {
  it("builds stable storage and step check keys", () => {
    expect(getPlanProgressStorageKey("tok123")).toBe(
      "schemio-plan-progress:tok123"
    );
    expect(makeStepCheckKey("udid-card", "aadhaar_card")).toBe(
      "udid-card::aadhaar_card"
    );
  });

  it("localizes scheme names with English fallback", () => {
    const scheme = {
      name: "UDID Card",
      localizedNames: { hi: "यूडीआईडी कार्ड", mr: "यूडीआयडी कार्ड" },
    };
    expect(getLocalizedSchemeName(scheme, "en")).toBe("UDID Card");
    expect(getLocalizedSchemeName(scheme, "hi")).toBe("यूडीआईडी कार्ड");
    expect(getLocalizedSchemeName(scheme, "mr")).toBe("यूडीआयडी कार्ड");
  });

  it("partitions schemes into eligible plans vs insufficient-info items and finds latest verified date", () => {
    const schemes: VerifiedPlanSchemeSummary[] = [
      {
        slug: "s1",
        name: "Scheme One",
        localizedNames: { hi: "योजना 1", mr: "योजना 1" },
        benefitSummary: "₹1,500/mo",
        level: "state",
        state: "Maharashtra",
        verdict: "ELIGIBLE",
        officialPortalUrl: "https://example.gov.in",
        applicationMode: "online_only",
        deadline: null,
        lastVerifiedDate: "2026-12-20",
        version: 1,
      },
      {
        slug: "s2",
        name: "Scheme Two",
        localizedNames: { hi: "योजना 2", mr: "योजना 2" },
        benefitSummary: "Grant",
        level: "central",
        state: null,
        verdict: "INSUFFICIENT_INFO",
        officialPortalUrl: "https://example.gov.in",
        applicationMode: "hybrid",
        deadline: null,
        lastVerifiedDate: "2026-12-27",
        version: 1,
      },
    ];
    const evals: SchemeEvaluation[] = [
      {
        slug: "s1",
        version: 1,
        verdict: "ELIGIBLE",
        passed: [],
        failed: { hardExclusions: [], fixableGaps: [] },
        unknown: [],
      },
      {
        slug: "s2",
        version: 1,
        verdict: "INSUFFICIENT_INFO",
        passed: [],
        failed: { hardExclusions: [], fixableGaps: [] },
        unknown: [],
      },
    ];
    const plans: ActionPlan[] = [
      {
        slug: "s1",
        steps: [],
        criticalPathDays: 0,
        tripSummary: { online: 1, visits: 0 },
      },
    ];

    const out = partitionPlanSchemes(schemes, evals, plans);
    expect(out.eligible).toHaveLength(1);
    expect(out.eligible[0]?.scheme.slug).toBe("s1");
    expect(out.insufficientInfo).toHaveLength(1);
    expect(out.insufficientInfo[0]?.scheme.slug).toBe("s2");
    expect(out.latestVerifiedDate).toBe("2026-12-27");
    expect(formatShortDate("2026-12-27")).toContain("2026");
  });
});
