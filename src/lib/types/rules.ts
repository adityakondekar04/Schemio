import { z } from "zod";
import { ApplicationModeSchema } from "./documents";
import { VALID_FACT_KEYS, type FactKey } from "./facts";

export const RuleOperatorSchema = z.enum([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "not_in",
  "is_true",
  "is_false",
]);

export type RuleOperator = z.infer<typeof RuleOperatorSchema>;

export const CitationSchema = z.object({
  clauseId: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  sourceTitle: z.string().trim().min(1),
  sourceUrl: z.string().url().startsWith("https://"),
  verifiedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "verifiedDate must be YYYY-MM-DD."),
  unverified: z.boolean().optional(),
  note: z.string().optional(),
});

export type Citation = z.infer<typeof CitationSchema>;

const PredicateValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.union([z.string(), z.number()])).min(1),
]);

export const AtomicPredicateSchema = z.object({
  id: z.string().trim().min(1),
  fact: z.string().trim().min(1),
  op: RuleOperatorSchema,
  value: PredicateValueSchema.optional(),
  kind: z.enum(["eligibility", "exclusion", "prerequisite"]),
  fixable: z.boolean().optional(),
  fixHint: z.string().optional(),
  citation: CitationSchema,
});

export type AtomicPredicate = Omit<
  z.infer<typeof AtomicPredicateSchema>,
  "fact"
> & {
  fact: FactKey;
};

export type RuleExpression =
  | { all: RuleExpression[] }
  | { any: RuleExpression[] }
  | AtomicPredicate;

export const RuleExpressionSchema: z.ZodType<RuleExpression> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(RuleExpressionSchema).min(1) }).strict(),
    z.object({ any: z.array(RuleExpressionSchema).min(1) }).strict(),
    AtomicPredicateSchema.strict() as unknown as z.ZodType<AtomicPredicate>,
  ])
);

/**
 * Traverses a RuleExpression tree and collects every AtomicPredicate with its
 * JSON path for diagnostics, counting, and cross-reference validation.
 */
export function collectPredicates(
  expr: RuleExpression,
  basePath: (string | number)[] = ["rules"]
): { predicate: AtomicPredicate; path: (string | number)[] }[] {
  if ("all" in expr) {
    return expr.all.flatMap((child, idx) =>
      collectPredicates(child, [...basePath, "all", idx])
    );
  }
  if ("any" in expr) {
    return expr.any.flatMap((child, idx) =>
      collectPredicates(child, [...basePath, "any", idx])
    );
  }
  return [{ predicate: expr, path: basePath }];
}

export const DeadlineSchema = z.object({
  type: z.enum(["rolling", "fixed"]),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "deadline.date must be YYYY-MM-DD.")
    .optional(),
  label: z.string().trim().min(1),
});

export const SchemeMetadataSchema = z
  .object({
    isDemo: z.boolean().optional(),
    benefitAmountSummary: z.string().optional(),
    note: z.string().optional(),
  })
  .catchall(z.unknown());

function buildBaseSchemeSchema() {
  return z.object({
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]+$/, "slug must be kebab-case."),
    name: z.string().trim().min(1),
    localizedNames: z.object({
      hi: z.string().trim().min(1),
      mr: z.string().trim().min(1),
    }),
    department: z.string().trim().min(1),
    level: z.enum(["central", "state"]),
    state: z.string().trim().min(1).optional(),
    version: z.number().int().positive(),
    lastVerifiedDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "lastVerifiedDate must be YYYY-MM-DD."),
    benefitSummary: z.string().trim().min(1),
    applicationMode: ApplicationModeSchema,
    officialPortalUrl: z.string().url().startsWith("https://"),
    deadline: DeadlineSchema.optional(),
    tags: z.array(z.string().trim().min(1)),
    metadata: SchemeMetadataSchema.optional(),
    rules: RuleExpressionSchema,
    requiredDocuments: z.array(z.string().trim().min(1)),
    alternativeSchemeSlugs: z.array(z.string().trim().min(1)),
    note: z.string().optional(),
  });
}

/**
 * Creates a SchemeRuleDocument validator that also cross-checks:
 * - Every predicate `fact` is a canonical FactKey
 * - Every `requiredDocuments` entry exists in `documents.json`
 * - `state` is required when `level === "state"`
 * - `deadline.date` is required when `deadline.type === "fixed"`
 */
export function createSchemeRuleDocumentSchema(
  validDocumentIds?: ReadonlySet<string>
) {
  return buildBaseSchemeSchema().superRefine((doc, ctx) => {
    if (doc.level === "state" && !doc.state) {
      ctx.addIssue({
        code: "custom",
        path: ["state"],
        message: 'State-level schemes must declare a "state" field.',
      });
    }

    if (doc.deadline?.type === "fixed" && !doc.deadline.date) {
      ctx.addIssue({
        code: "custom",
        path: ["deadline", "date"],
        message: 'Fixed deadlines must declare an ISO "date".',
      });
    }

    const seenIds = new Set<string>();
    for (const { predicate, path } of collectPredicates(doc.rules)) {
      if (seenIds.has(predicate.id)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "id"],
          message: `Duplicate predicate id "${predicate.id}".`,
        });
      }
      seenIds.add(predicate.id);

      if (!VALID_FACT_KEYS.has(predicate.fact)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "fact"],
          message: `Unknown fact key "${predicate.fact}" in predicate "${predicate.id}".`,
        });
      }

      if (
        (predicate.op === "is_true" || predicate.op === "is_false") &&
        predicate.value !== undefined
      ) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "value"],
          message: `Operator "${predicate.op}" should not specify a value.`,
        });
      }

      if (
        predicate.op !== "is_true" &&
        predicate.op !== "is_false" &&
        predicate.value === undefined
      ) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "value"],
          message: `Operator "${predicate.op}" requires a value.`,
        });
      }
    }

    if (validDocumentIds) {
      doc.requiredDocuments.forEach((docId, idx) => {
        if (!validDocumentIds.has(docId)) {
          ctx.addIssue({
            code: "custom",
            path: ["requiredDocuments", idx],
            message: `Unknown document id "${docId}" (not found in documents.json).`,
          });
        }
      });
    }
  });
}

export const SchemeRuleDocumentSchema = createSchemeRuleDocumentSchema();
export type SchemeRuleDocument = z.infer<typeof SchemeRuleDocumentSchema>;
