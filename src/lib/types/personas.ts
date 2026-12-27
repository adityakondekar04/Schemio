import { z } from "zod";
import { UserProfileFactsSchema } from "./facts";

export const VerdictSchema = z.enum([
  "ELIGIBLE",
  "INELIGIBLE",
  "INSUFFICIENT_INFO",
]);

export type Verdict = z.infer<typeof VerdictSchema>;

export const PersonaSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9_-]+$/, "Persona id must be lowercase alphanumeric."),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  language: z.enum(["en", "hi", "mr"]),
  caregiverMode: z.boolean(),
  openingMessage: z.string().trim().min(1),
  openingFacts: UserProfileFactsSchema.optional(),
  facts: UserProfileFactsSchema,
  expected: z.record(z.string(), VerdictSchema),
  mustCite: z.array(z.string().trim().min(1)).min(1),
  maxQuestions: z.number().int().min(0).max(5),
  note: z.string().optional(),
});

export type Persona = z.infer<typeof PersonaSchema>;

export const PersonasFileSchema = z.array(PersonaSchema).min(1);
export type PersonasFile = z.infer<typeof PersonasFileSchema>;
