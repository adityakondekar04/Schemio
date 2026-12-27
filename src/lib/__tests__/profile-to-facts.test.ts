import { describe, expect, it } from "vitest";
import { profileToFacts } from "@/lib/facts/profileToFacts";

describe("profileToFacts", () => {
  it("maps salaried to salaried_private and leaves has_govt_employee_in_family undefined", () => {
    const { facts, provenance } = profileToFacts(
      {
        name: "Asha",
        language: "en",
        role: "self",
        age: 29,
        gender: "female",
        state: "Maharashtra",
        area: "urban",
        occupation: "salaried",
        category: "obc",
        income: "1l_2_5l",
        hasDisability: true,
        disabilityTier: "80",
      },
      "2026-12-27T02:00:00.000Z"
    );

    expect(facts.occupation).toBe("salaried_private");
    expect(facts.has_govt_employee_in_family).toBeUndefined();
    expect(facts.income_band).toBe("1l_2_5l");
    expect(facts.disability_percentage).toBe(80);
    expect(provenance.disability_percentage?.note).toBe("tier lower bound");
    expect(provenance.disability_percentage?.source).toBe("user_verified");
  });

  it("maps 40% tier as lower bound 40 and omits disability_percentage when no disability", () => {
    const with40 = profileToFacts({
      name: "Rohan",
      language: "mr",
      role: "self",
      hasDisability: true,
      disabilityTier: "40",
    });
    expect(with40.facts.disability_percentage).toBe(40);
    expect(with40.provenance.disability_percentage?.note).toBe(
      "tier lower bound"
    );

    const without = profileToFacts({
      name: "Meera",
      language: "hi",
      role: "self",
      hasDisability: false,
      disabilityTier: "80",
    });
    expect(without.facts.has_disability).toBe(false);
    expect(without.facts.disability_percentage).toBeUndefined();
  });

  it("keeps omitted profile fields undefined and produces facts ready for evaluateSchemes", () => {
    const minimal = profileToFacts({
      name: "Kiran",
      language: "en",
      role: "self",
      state: "Maharashtra",
      income: "under_1l",
    });

    expect(minimal.facts.state).toBe("Maharashtra");
    expect(minimal.facts.income_band).toBe("under_1l");
    expect(minimal.facts.age).toBeUndefined();
    expect(minimal.facts.gender).toBeUndefined();
    expect(minimal.facts.occupation).toBeUndefined();
    expect(minimal.facts.owns_four_wheeler).toBeUndefined();
    expect(minimal.facts.annual_family_income_inr).toBeUndefined();
  });

  it("maps exact disability %, salariedSector, exclusions, and document readiness", () => {
    const { facts, provenance } = profileToFacts({
      name: "Vikas",
      language: "en",
      role: "self",
      occupation: "salaried",
      salariedSector: "salaried_govt",
      annualIncomeInr: 195000,
      isBpl: false,
      ownsAgriculturalLand: true,
      landHectares: 1.2,
      hasDisability: true,
      disabilityTier: "40",
      disabilityPercentage: 65,
      disabilityType: "visual",
      ownsFourWheeler: false,
      isIncomeTaxPayer: false,
      hasGovtEmployeeInFamily: true,
      receivingOtherStatePension: false,
      monthsSinceLastAidReceived: 40,
      hasAadhaar: true,
      hasAadhaarBankSeeded: true,
      hasUdidCard: false,
      hasDisabilityCertificate: true,
      hasIncomeCertificate: true,
      hasDomicileCertificate: false,
      hasRationCard: true,
      hasCasteCertificate: false,
    });

    expect(facts.occupation).toBe("salaried_govt");
    expect(provenance.occupation?.note).toBeUndefined();
    expect(facts.annual_family_income_inr).toBe(195000);
    expect(facts.disability_percentage).toBe(65);
    expect(provenance.disability_percentage?.note).toBeUndefined();
    expect(facts.disability_type).toBe("visual");
    expect(facts.land_hectares).toBe(1.2);
    expect(facts.has_govt_employee_in_family).toBe(true);
    expect(facts.months_since_last_aid_received).toBe(40);
    expect(facts.has_aadhaar_bank_seeded).toBe(true);
    expect(facts.has_udid_card).toBe(false);
    expect(facts.has_ration_card).toBe(true);
  });
});
