import { z } from "zod";
import { VALID_FACT_KEYS } from "./facts";

export const LocalizedTextSchema = z.object({
  en: z.string().trim().min(1),
  hi: z.string().trim().min(1),
  mr: z.string().trim().min(1),
});

export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const QuestionChipSchema = z.object({
  label: LocalizedTextSchema,
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export type QuestionChip = z.infer<typeof QuestionChipSchema>;

export const QuestionSchema = z
  .object({
    fact: z.string().trim().min(1),
    type: z.enum(["boolean", "choice", "number"]),
    prompt: LocalizedTextSchema,
    caregiverPrompt: LocalizedTextSchema,
    chips: z.array(QuestionChipSchema).min(1).max(4),
    whyTemplate: LocalizedTextSchema.refine(
      (t) =>
        t.en.includes("{schemes}") &&
        t.hi.includes("{schemes}") &&
        t.mr.includes("{schemes}"),
      "whyTemplate must contain {schemes} placeholder in en, hi, and mr."
    ),
    note: z.string().optional(),
  })
  .superRefine((q, ctx) => {
    if (!VALID_FACT_KEYS.has(q.fact)) {
      ctx.addIssue({
        code: "custom",
        path: ["fact"],
        message: `Unknown fact key "${q.fact}".`,
      });
    }
  });

export type QuestionDefinition = z.infer<typeof QuestionSchema>;

export const QuestionsMapSchema = z
  .record(z.string(), QuestionSchema)
  .superRefine((questions, ctx) => {
    for (const [key, q] of Object.entries(questions)) {
      if (q.fact !== key) {
        ctx.addIssue({
          code: "custom",
          path: [key, "fact"],
          message: `Question map key "${key}" must match fact "${q.fact}".`,
        });
      }
    }
  });

export type QuestionsMap = z.infer<typeof QuestionsMapSchema>;
