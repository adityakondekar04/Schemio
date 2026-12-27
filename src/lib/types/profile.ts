export type PreferredLang = "en" | "hi" | "mr";
export type AccountRole = "self" | "caregiver";
export type GenderOption = "female" | "male" | "other";
export type AreaOption = "rural" | "urban";
export type OccupationOption =
  | "student"
  | "farmer"
  | "salaried"
  | "self_employed"
  | "homemaker"
  | "unemployed"
  | "retired";
export type SalariedSectorOption = "salaried_private" | "salaried_govt";
export type CategoryOption =
  | "general"
  | "obc"
  | "sc"
  | "st"
  | "ews"
  | "nt_vjnt";
export type IncomeBand =
  | "under_1l"
  | "1l_2_5l"
  | "2_5l_5l"
  | "5l_8l"
  | "above_8l";
export type DisabilityTier = "40" | "80";
export type DisabilityTypeOption =
  | "locomotor"
  | "visual"
  | "hearing"
  | "intellectual"
  | "multiple"
  | "other";

export interface DashboardProfile {
  // Account & Preferences
  name: string;
  phone?: string;
  language: PreferredLang;
  role: AccountRole;

  // Core Demographics
  age?: number;
  gender?: GenderOption;
  state?: string;
  area?: AreaOption;
  category?: CategoryOption;

  // Economic & Household
  occupation?: OccupationOption;
  salariedSector?: SalariedSectorOption;
  income?: IncomeBand;
  annualIncomeInr?: number;
  isBpl?: boolean;
  ownsAgriculturalLand?: boolean;
  landHectares?: number;

  // Disability (PwD)
  hasDisability?: boolean;
  disabilityTier?: DisabilityTier;
  disabilityPercentage?: number;
  disabilityType?: DisabilityTypeOption;

  // Exclusion Triggers
  ownsFourWheeler?: boolean;
  isIncomeTaxPayer?: boolean;
  hasGovtEmployeeInFamily?: boolean;
  receivingOtherStatePension?: boolean;
  monthsSinceLastAidReceived?: number;

  // Document Readiness
  hasAadhaar?: boolean;
  hasAadhaarBankSeeded?: boolean;
  hasUdidCard?: boolean;
  hasDisabilityCertificate?: boolean;
  hasIncomeCertificate?: boolean;
  hasDomicileCertificate?: boolean;
  hasRationCard?: boolean;
  hasCasteCertificate?: boolean;
}

export interface ProfileAccountInfo {
  email: string;
  phoneE164?: string | null;
  needsPhone?: boolean;
  createdAt?: string;
  hasPassword: boolean;
  googleLinked: boolean;
}

export const PROFILE_STORAGE_KEY = "schemio-profile";

export const DEFAULT_PROFILE: DashboardProfile = {
  name: "Citizen",
  language: "en",
  role: "self",
  state: "Maharashtra",
  area: "urban",
  occupation: "student",
  income: "1l_2_5l",
  hasDisability: true,
  disabilityTier: "40",
};

const CORE_COMPLETENESS_FIELDS: (keyof DashboardProfile)[] = [
  "phone",
  "age",
  "gender",
  "state",
  "area",
  "category",
  "occupation",
  "income",
  "hasDisability",
  "ownsFourWheeler",
  "isIncomeTaxPayer",
  "hasGovtEmployeeInFamily",
  "hasAadhaar",
];

/**
 * Computes profile completeness over core eligibility questions (0–100%).
 * Does not penalize users for optional follow-up fields like land hectares
 * or disability percentage when not applicable.
 */
export function computeProfileCompleteness(profile: DashboardProfile): {
  filled: number;
  total: number;
  percent: number;
} {
  let filled = 0;
  for (const key of CORE_COMPLETENESS_FIELDS) {
    const val = profile[key];
    if (val !== undefined && val !== null && val !== "") {
      filled += 1;
    }
  }
  const total = CORE_COMPLETENESS_FIELDS.length;
  return {
    filled,
    total,
    percent: Math.round((filled / total) * 100),
  };
}
