import { z } from "zod";

export const IncomeBandSchema = z.enum([
  "under_1l",
  "1l_2_5l",
  "2_5l_5l",
  "5l_8l",
  "above_8l",
]);

export type IncomeBand = z.infer<typeof IncomeBandSchema>;

export const UserProfileFactsSchema = z.object({
  // Core Demographics
  age: z.number().int().min(0).max(120).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  state: z.string().trim().min(1).max(60).optional(),
  residence_area: z.enum(["rural", "urban"]).optional(),
  category: z
    .enum(["general", "sc", "st", "obc", "nt_vjnt", "ews"])
    .optional(),

  // Economic & Household
  annual_family_income_inr: z.number().finite().min(0).optional(),
  income_band: IncomeBandSchema.optional(),
  is_bpl: z.boolean().optional(),
  occupation: z
    .enum([
      "farmer",
      "student",
      "unemployed",
      "self_employed",
      "salaried_private",
      "salaried_govt",
      "homemaker",
      "retired",
    ])
    .optional(),
  owns_agricultural_land: z.boolean().optional(),
  land_hectares: z.number().finite().min(0).optional(),

  // PwD-Specific Attributes
  has_disability: z.boolean().optional(),
  disability_percentage: z.number().finite().min(0).max(100).optional(),
  disability_type: z
    .enum([
      "locomotor",
      "visual",
      "hearing",
      "intellectual",
      "multiple",
      "other",
    ])
    .optional(),

  // Fine-Print Exclusion Triggers
  owns_four_wheeler: z.boolean().optional(),
  is_income_tax_payer: z.boolean().optional(),
  has_govt_employee_in_family: z.boolean().optional(),
  receiving_other_state_pension: z.boolean().optional(),
  months_since_last_aid_received: z.number().finite().min(0).optional(),

  // Document & Prerequisite Readiness
  has_aadhaar: z.boolean().optional(),
  has_aadhaar_bank_seeded: z.boolean().optional(),
  has_udid_card: z.boolean().optional(),
  has_disability_certificate: z.boolean().optional(),
  has_income_certificate: z.boolean().optional(),
  has_domicile_certificate: z.boolean().optional(),
  has_ration_card: z.boolean().optional(),
  has_caste_certificate: z.boolean().optional(),
});

export type UserProfileFacts = z.infer<typeof UserProfileFactsSchema>;
export type FactKey = keyof UserProfileFacts;

export const VALID_FACT_KEYS: ReadonlySet<string> = new Set<string>(
  Object.keys(UserProfileFactsSchema.shape)
);

export const FactProvenanceSchema = z.object({
  value: z.unknown(),
  source: z.enum(["llm_extracted", "chip_selected", "user_verified"]),
  evidenceQuote: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  note: z.string().optional(),
  updatedAt: z.string().min(1),
});

export type FactProvenance = z.infer<typeof FactProvenanceSchema>;
export type FactProvenanceMap = Partial<Record<FactKey, FactProvenance>>;
