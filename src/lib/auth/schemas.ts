import { z } from "zod";
import { normalizeE164 } from "@/lib/whatsapp/phone";
import { getUtf8ByteLength, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from "./password";

export const PreferredLangSchema = z.enum(["en", "hi", "mr"]);
export const AccountRoleSchema = z.enum(["self", "caregiver"]);
export const GenderOptionSchema = z.enum(["female", "male", "other"]);
export const AreaOptionSchema = z.enum(["rural", "urban"]);
export const OccupationOptionSchema = z.enum([
  "student",
  "farmer",
  "salaried",
  "self_employed",
  "homemaker",
  "unemployed",
  "retired",
]);
export const CategoryOptionSchema = z.enum([
  "general",
  "obc",
  "sc",
  "st",
  "ews",
  "nt_vjnt",
]);
export const IncomeBandSchema = z.enum([
  "under_1l",
  "1l_2_5l",
  "2_5l_5l",
  "5l_8l",
  "above_8l",
]);
export const DisabilityTierSchema = z.enum(["40", "80"]);
export const SalariedSectorSchema = z.enum(["salaried_private", "salaried_govt"]);
export const DisabilityTypeSchema = z.enum([
  "locomotor",
  "visual",
  "hearing",
  "intellectual",
  "multiple",
  "other",
]);

export const SignUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your full name.")
    .max(100, "Name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254, "Email address is too long."),
  phone: z
    .string()
    .trim()
    .min(1, "Enter your mobile number.")
    .transform((val) => normalizeE164(val))
    .refine(
      (val): val is string => val !== null,
      "Enter a valid mobile number (e.g. +91 98765 43210)."
    ),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
    .refine(
      (val) => getUtf8ByteLength(val) <= MAX_PASSWORD_BYTES,
      `Password must be at most ${MAX_PASSWORD_BYTES} bytes.`
    ),
});

export const SignInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254, "Email address is too long."),
  password: z.string().min(1, "Enter your password."),
});

export const ProfilePatchSchema = z.object({
  // Account & Preferences
  name: z.string().trim().min(1).max(100).optional(),
  phone: z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .transform((val, ctx) => {
          if (val === "") return null;
          const normalized = normalizeE164(val);
          if (!normalized) {
            ctx.addIssue({
              code: "custom",
              message: "Enter a valid mobile number (e.g. +91 98765 43210).",
            });
            return z.NEVER;
          }
          return normalized;
        }),
    ])
    .optional(),
  language: PreferredLangSchema.optional(),
  role: AccountRoleSchema.optional(),

  // Core Demographics
  age: z.number().int().min(1).max(120).nullable().optional(),
  gender: GenderOptionSchema.nullable().optional(),
  state: z.string().trim().min(1).max(60).nullable().optional(),
  area: AreaOptionSchema.nullable().optional(),
  category: CategoryOptionSchema.nullable().optional(),

  // Economic & Household
  occupation: OccupationOptionSchema.nullable().optional(),
  salariedSector: SalariedSectorSchema.nullable().optional(),
  income: IncomeBandSchema.nullable().optional(),
  annualIncomeInr: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  isBpl: z.boolean().nullable().optional(),
  ownsAgriculturalLand: z.boolean().nullable().optional(),
  landHectares: z.number().finite().min(0).max(10_000).nullable().optional(),

  // Disability (PwD)
  hasDisability: z.boolean().nullable().optional(),
  disabilityTier: DisabilityTierSchema.nullable().optional(),
  disabilityPercentage: z.number().finite().min(0).max(100).nullable().optional(),
  disabilityType: DisabilityTypeSchema.nullable().optional(),

  // Exclusion Triggers
  ownsFourWheeler: z.boolean().nullable().optional(),
  isIncomeTaxPayer: z.boolean().nullable().optional(),
  hasGovtEmployeeInFamily: z.boolean().nullable().optional(),
  receivingOtherStatePension: z.boolean().nullable().optional(),
  monthsSinceLastAidReceived: z.number().finite().min(0).max(600).nullable().optional(),

  // Document Readiness
  hasAadhaar: z.boolean().nullable().optional(),
  hasAadhaarBankSeeded: z.boolean().nullable().optional(),
  hasUdidCard: z.boolean().nullable().optional(),
  hasDisabilityCertificate: z.boolean().nullable().optional(),
  hasIncomeCertificate: z.boolean().nullable().optional(),
  hasDomicileCertificate: z.boolean().nullable().optional(),
  hasRationCard: z.boolean().nullable().optional(),
  hasCasteCertificate: z.boolean().nullable().optional(),

  // Optional optimistic concurrency guard (matches `user_profiles.version`)
  expectedVersion: z.number().int().positive().optional(),
});

export type ProfilePatchInput = z.infer<typeof ProfilePatchSchema>;

export interface StoredPreferences {
  language: "en" | "hi" | "mr";
  role: "self" | "caregiver";
}

/**
 * Pure merge helper for partial profile updates:
 * - `undefined` fields are left unchanged.
 * - `null` fields explicitly clear the stored attribute.
 * - Clearing `hasDisability` (`false` or `null`) also clears `disabilityTier`.
 */
export function mergeProfilePatch(
  existingProfile: Record<string, unknown>,
  existingPreferences: Partial<StoredPreferences>,
  patch: ProfilePatchInput
): {
  profile: Record<string, unknown>;
  preferences: StoredPreferences;
} {
  const nextProfile: Record<string, unknown> = { ...existingProfile };
  const nextPreferences: StoredPreferences = {
    language: existingPreferences.language ?? "en",
    role: existingPreferences.role ?? "self",
  };

  const profileKeys = [
    "name",
    "phone",
    "language",
    "role",
    "age",
    "gender",
    "state",
    "area",
    "occupation",
    "salariedSector",
    "category",
    "income",
    "annualIncomeInr",
    "isBpl",
    "ownsAgriculturalLand",
    "landHectares",
    "hasDisability",
    "disabilityTier",
    "disabilityPercentage",
    "disabilityType",
    "ownsFourWheeler",
    "isIncomeTaxPayer",
    "hasGovtEmployeeInFamily",
    "receivingOtherStatePension",
    "monthsSinceLastAidReceived",
    "hasAadhaar",
    "hasAadhaarBankSeeded",
    "hasUdidCard",
    "hasDisabilityCertificate",
    "hasIncomeCertificate",
    "hasDomicileCertificate",
    "hasRationCard",
    "hasCasteCertificate",
  ] as const;

  for (const key of profileKeys) {
    if (patch[key] === undefined) continue;
    if (patch[key] === null) {
      delete nextProfile[key];
    } else {
      nextProfile[key] = patch[key];
    }
  }

  if (patch.language !== undefined) {
    nextPreferences.language = patch.language;
  }
  if (patch.role !== undefined) {
    nextPreferences.role = patch.role;
  }
  if (patch.hasDisability === false || patch.hasDisability === null) {
    delete nextProfile.disabilityTier;
    delete nextProfile.disabilityPercentage;
    delete nextProfile.disabilityType;
  }
  if (patch.ownsAgriculturalLand === false || patch.ownsAgriculturalLand === null) {
    delete nextProfile.landHectares;
  }
  if (patch.occupation !== undefined && patch.occupation !== "salaried") {
    delete nextProfile.salariedSector;
  }

  return { profile: nextProfile, preferences: nextPreferences };
}
