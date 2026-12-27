import { describe, expect, it } from "vitest";
import { factsToProfilePatch } from "./factsToProfile";
import { profileToFacts } from "./profileToFacts";

describe("factsToProfilePatch", () => {
  it("maps confirmed facts back to profile patch including salaried sector and disability tier", () => {
    const patch = factsToProfilePatch({
      age: 42,
      gender: "female",
      state: "Maharashtra",
      residence_area: "rural",
      occupation: "salaried_govt",
      annual_family_income_inr: 120000,
      is_bpl: true,
      has_disability: true,
      disability_percentage: 82,
      disability_type: "locomotor",
      owns_four_wheeler: false,
      has_aadhaar: true,
      has_udid_card: false,
    });

    expect(patch).toEqual({
      age: 42,
      gender: "female",
      state: "Maharashtra",
      area: "rural",
      occupation: "salaried",
      salariedSector: "salaried_govt",
      annualIncomeInr: 120000,
      isBpl: true,
      hasDisability: true,
      disabilityPercentage: 82,
      disabilityTier: "80",
      disabilityType: "locomotor",
      ownsFourWheeler: false,
      hasAadhaar: true,
      hasUdidCard: false,
    });
  });

  it("omits undefined fields so unrelated profile data is never cleared", () => {
    const patch = factsToProfilePatch({ state: "Maharashtra" });
    expect(patch).toEqual({ state: "Maharashtra" });
    expect("age" in patch).toBe(false);
    expect("ownsFourWheeler" in patch).toBe(false);
  });

  it("round-trips cleanly with profileToFacts", () => {
    const original = {
      name: "Asha",
      language: "mr" as const,
      role: "self" as const,
      age: 34,
      gender: "female" as const,
      state: "Maharashtra",
      area: "urban" as const,
      occupation: "salaried" as const,
      salariedSector: "salaried_private" as const,
      annualIncomeInr: 160000,
      hasDisability: true,
      disabilityPercentage: 55,
      disabilityTier: "40" as const,
      ownsFourWheeler: false,
      hasAadhaarBankSeeded: true,
    };

    const { facts } = profileToFacts(original);
    const patch = factsToProfilePatch(facts);
    expect(patch.age).toBe(34);
    expect(patch.occupation).toBe("salaried");
    expect(patch.salariedSector).toBe("salaried_private");
    expect(patch.disabilityPercentage).toBe(55);
    expect(patch.disabilityTier).toBe("40");
    expect(patch.ownsFourWheeler).toBe(false);
    expect(patch.hasAadhaarBankSeeded).toBe(true);
  });

  it("skips age 0 because profile age requires >= 1", () => {
    const patch = factsToProfilePatch({ age: 0, state: "Maharashtra" });
    expect(patch.age).toBeUndefined();
    expect(patch.state).toBe("Maharashtra");
  });
});
