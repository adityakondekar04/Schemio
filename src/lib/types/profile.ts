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

export interface DashboardProfile {
  name: string;
  language: PreferredLang;
  role: AccountRole;
  age?: number;
  gender?: GenderOption;
  state?: string;
  area?: AreaOption;
  occupation?: OccupationOption;
  category?: CategoryOption;
  income?: IncomeBand;
  hasDisability?: boolean;
  disabilityTier?: DisabilityTier;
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
