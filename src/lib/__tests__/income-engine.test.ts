import { describe, expect, it } from "vitest";
import {
  evaluateIncomeComparison,
  resolveIncomeRange,
} from "@/lib/engine/income";

describe("income interval resolution & tri-state comparison", () => {
  it("prefers exact annual_family_income_inr over income_band", () => {
    const range = resolveIncomeRange({
      annual_family_income_inr: 45_000,
      income_band: "5l_8l",
    });
    expect(range).toEqual({ min: 45_000, max: 45_000, source: "exact" });
  });

  it("returns UNKNOWN when an income band straddles the threshold", () => {
    // under_1l = [0, 100_000] straddles 50_000
    expect(
      evaluateIncomeComparison({ income_band: "under_1l" }, "lte", 50_000)
    ).toBe("UNKNOWN");
    // 2_5l_5l = [250_001, 500_000] straddles 360_000
    expect(
      evaluateIncomeComparison({ income_band: "2_5l_5l" }, "lte", 360_000)
    ).toBe("UNKNOWN");
  });

  it("returns PASS or FAIL definitively when the entire band lies on one side", () => {
    expect(
      evaluateIncomeComparison({ income_band: "1l_2_5l" }, "lte", 250_000)
    ).toBe("PASS");
    expect(
      evaluateIncomeComparison({ income_band: "1l_2_5l" }, "lte", 50_000)
    ).toBe("FAIL");
    expect(
      evaluateIncomeComparison({ income_band: "5l_8l" }, "gte", 500_000)
    ).toBe("PASS");
    expect(
      evaluateIncomeComparison({ income_band: "under_1l" }, "gt", 200_000)
    ).toBe("FAIL");
    expect(evaluateIncomeComparison({}, "lte", 250_000)).toBe("UNKNOWN");
  });

  it("evaluates exact income accurately across all comparison operators", () => {
    expect(
      evaluateIncomeComparison({ annual_family_income_inr: 50_000 }, "lte", 50_000)
    ).toBe("PASS");
    expect(
      evaluateIncomeComparison({ annual_family_income_inr: 50_000 }, "lt", 50_000)
    ).toBe("FAIL");
    expect(
      evaluateIncomeComparison({ annual_family_income_inr: 50_001 }, "gt", 50_000)
    ).toBe("PASS");
  });
});
