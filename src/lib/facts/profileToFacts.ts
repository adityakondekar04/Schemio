import type { DashboardProfile } from "@/lib/types/profile";
import type { FactProvenanceMap, UserProfileFacts } from "@/lib/types/facts";

export interface ProfileToFactsResult {
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
}

/**
 * Maps a sign-up / dashboard / profile page record into canonical
 * `UserProfileFacts` with explicit `user_verified` provenance metadata.
 *
 * Important semantic choices:
 * - `salaried` uses `salariedSector` when specified; otherwise maps
 *   tentatively to `salaried_private` with a note so the engine can clarify.
 * - Exact `disabilityPercentage` wins over `disabilityTier` (`"40" | "80"`),
 *   which otherwise maps as a lower bound with note `"tier lower bound"`.
 */
export function profileToFacts(
  profile: DashboardProfile,
  nowIso: string = new Date().toISOString()
): ProfileToFactsResult {
  const facts: UserProfileFacts = {};
  const provenance: FactProvenanceMap = {};

  const set = <K extends keyof UserProfileFacts>(
    key: K,
    value: UserProfileFacts[K],
    note?: string
  ) => {
    if (value === undefined) return;
    facts[key] = value;
    provenance[key] = {
      value,
      source: "user_verified",
      ...(note ? { note } : {}),
      updatedAt: nowIso,
    };
  };

  // Core Demographics
  set("age", profile.age);
  set("gender", profile.gender);
  set("state", profile.state);
  set("residence_area", profile.area);
  set("category", profile.category);

  // Economic & Household
  set("income_band", profile.income);
  set("annual_family_income_inr", profile.annualIncomeInr);
  set("is_bpl", profile.isBpl);
  set("owns_agricultural_land", profile.ownsAgriculturalLand);
  if (profile.ownsAgriculturalLand !== false) {
    set("land_hectares", profile.landHectares);
  }

  if (profile.occupation) {
    if (profile.occupation === "salaried") {
      if (profile.salariedSector) {
        set("occupation", profile.salariedSector);
      } else {
        set(
          "occupation",
          "salaried_private",
          "mapped from salaried; govt vs private status unconfirmed"
        );
      }
    } else {
      set("occupation", profile.occupation);
    }
  }

  // Disability (PwD)
  set("has_disability", profile.hasDisability);
  if (profile.hasDisability === true) {
    if (typeof profile.disabilityPercentage === "number") {
      set("disability_percentage", profile.disabilityPercentage);
    } else if (profile.disabilityTier) {
      const pct = profile.disabilityTier === "80" ? 80 : 40;
      set("disability_percentage", pct, "tier lower bound");
    }
    set("disability_type", profile.disabilityType);
  }

  // Exclusion Triggers
  set("owns_four_wheeler", profile.ownsFourWheeler);
  set("is_income_tax_payer", profile.isIncomeTaxPayer);
  set("has_govt_employee_in_family", profile.hasGovtEmployeeInFamily);
  set("receiving_other_state_pension", profile.receivingOtherStatePension);
  set("months_since_last_aid_received", profile.monthsSinceLastAidReceived);

  // Document Readiness
  set("has_aadhaar", profile.hasAadhaar);
  set("has_aadhaar_bank_seeded", profile.hasAadhaarBankSeeded);
  set("has_udid_card", profile.hasUdidCard);
  set("has_disability_certificate", profile.hasDisabilityCertificate);
  set("has_income_certificate", profile.hasIncomeCertificate);
  set("has_domicile_certificate", profile.hasDomicileCertificate);
  set("has_ration_card", profile.hasRationCard);
  set("has_caste_certificate", profile.hasCasteCertificate);

  return { facts, provenance };
}
