import type { ProfilePatchInput } from "@/lib/auth/schemas";
import type { UserProfileFacts } from "@/lib/types/facts";

/**
 * Reverse mapper from canonical `UserProfileFacts` to a partial
 * `ProfilePatchInput` suitable for syncing **confirmed** facts back into
 * `UserProfile.profileJson` (long-term user memory across sessions).
 *
 * Rules:
 * - Only explicitly defined fields are included (never clears unrelated fields).
 * - Callers MUST pass only user-confirmed facts (`chip_selected` or
 *   `user_verified`), never raw unconfirmed `llm_extracted` guesses.
 */
export function factsToProfilePatch(
  facts: Partial<UserProfileFacts>
): Omit<ProfilePatchInput, "expectedVersion"> {
  const patch: Omit<ProfilePatchInput, "expectedVersion"> = {};

  if (facts.age !== undefined && facts.age >= 1 && facts.age <= 120) {
    patch.age = Math.round(facts.age);
  }
  if (facts.gender !== undefined) {
    patch.gender = facts.gender;
  }
  if (facts.state !== undefined) {
    patch.state = facts.state;
  }
  if (facts.residence_area !== undefined) {
    patch.area = facts.residence_area;
  }
  if (facts.category !== undefined) {
    patch.category = facts.category;
  }

  // Economic & Household
  if (facts.income_band !== undefined) {
    patch.income = facts.income_band;
  }
  if (facts.annual_family_income_inr !== undefined) {
    patch.annualIncomeInr = facts.annual_family_income_inr;
  }
  if (facts.is_bpl !== undefined) {
    patch.isBpl = facts.is_bpl;
  }
  if (facts.owns_agricultural_land !== undefined) {
    patch.ownsAgriculturalLand = facts.owns_agricultural_land;
  }
  if (facts.land_hectares !== undefined) {
    patch.landHectares = facts.land_hectares;
  }
  if (facts.occupation !== undefined) {
    if (
      facts.occupation === "salaried_private" ||
      facts.occupation === "salaried_govt"
    ) {
      patch.occupation = "salaried";
      patch.salariedSector = facts.occupation;
    } else {
      patch.occupation = facts.occupation;
    }
  }

  // Disability (PwD)
  if (facts.has_disability !== undefined) {
    patch.hasDisability = facts.has_disability;
  }
  if (facts.disability_percentage !== undefined) {
    patch.disabilityPercentage = facts.disability_percentage;
    if (facts.disability_percentage >= 80) {
      patch.disabilityTier = "80";
    } else if (facts.disability_percentage >= 40) {
      patch.disabilityTier = "40";
    }
  }
  if (facts.disability_type !== undefined) {
    patch.disabilityType = facts.disability_type;
  }

  // Exclusion Triggers
  if (facts.owns_four_wheeler !== undefined) {
    patch.ownsFourWheeler = facts.owns_four_wheeler;
  }
  if (facts.is_income_tax_payer !== undefined) {
    patch.isIncomeTaxPayer = facts.is_income_tax_payer;
  }
  if (facts.has_govt_employee_in_family !== undefined) {
    patch.hasGovtEmployeeInFamily = facts.has_govt_employee_in_family;
  }
  if (facts.receiving_other_state_pension !== undefined) {
    patch.receivingOtherStatePension = facts.receiving_other_state_pension;
  }
  if (facts.months_since_last_aid_received !== undefined) {
    patch.monthsSinceLastAidReceived = facts.months_since_last_aid_received;
  }

  // Document Readiness
  if (facts.has_aadhaar !== undefined) {
    patch.hasAadhaar = facts.has_aadhaar;
  }
  if (facts.has_aadhaar_bank_seeded !== undefined) {
    patch.hasAadhaarBankSeeded = facts.has_aadhaar_bank_seeded;
  }
  if (facts.has_udid_card !== undefined) {
    patch.hasUdidCard = facts.has_udid_card;
  }
  if (facts.has_disability_certificate !== undefined) {
    patch.hasDisabilityCertificate = facts.has_disability_certificate;
  }
  if (facts.has_income_certificate !== undefined) {
    patch.hasIncomeCertificate = facts.has_income_certificate;
  }
  if (facts.has_domicile_certificate !== undefined) {
    patch.hasDomicileCertificate = facts.has_domicile_certificate;
  }
  if (facts.has_ration_card !== undefined) {
    patch.hasRationCard = facts.has_ration_card;
  }
  if (facts.has_caste_certificate !== undefined) {
    patch.hasCasteCertificate = facts.has_caste_certificate;
  }

  return patch;
}
