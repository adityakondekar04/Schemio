import { z } from "zod";
import {
  UserProfileFactsSchema,
  VALID_FACT_KEYS,
  type FactKey,
  type UserProfileFacts,
} from "@/lib/types/facts";

export const FactExtractionSchema = z.object({
  facts: UserProfileFactsSchema,
  evidence: z.record(z.string(), z.string()).optional().default({}),
  confidence: z
    .record(z.string(), z.number().min(0).max(1))
    .optional()
    .default({}),
});

export type FactExtraction = z.infer<typeof FactExtractionSchema>;

/**
 * Permissive envelope used right before `sanitizeExtraction()` so a single
 * out-of-range fact (e.g. `age: 400`) is dropped surgically rather than
 * discarding valid sibling facts extracted from the same user turn.
 */
export const RawFactExtractionSchema = z.object({
  facts: z.record(z.string(), z.unknown()).optional().default({}),
  evidence: z.record(z.string(), z.string()).optional().default({}),
  confidence: z.record(z.string(), z.number()).optional().default({}),
});

export type RawFactExtraction = z.infer<typeof RawFactExtractionSchema>;

export const LOW_CONFIDENCE_NUMERIC_THRESHOLD = 0.5;

export interface NeedsConfirmationItem {
  fact: FactKey;
  value: number;
  confidence: number;
  evidenceQuote: string;
}

export interface DroppedFactRecord {
  fact: string;
  reason:
    | "unknown_fact_key"
    | "range_or_type_invalid"
    | "missing_evidence"
    | "hallucinated_evidence";
  rawValue: unknown;
}

export interface SanitizedExtraction {
  facts: UserProfileFacts;
  evidence: Partial<Record<FactKey, string>>;
  confidence: Partial<Record<FactKey, number>>;
  needsConfirmation: NeedsConfirmationItem[];
  dropped: DroppedFactRecord[];
}

const DEVANAGARI_ZERO_CODE = 0x0966;

/**
 * Converts Devanagari digits (`०-९`) into ASCII digits (`0-9`).
 */
export function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) =>
    String(ch.charCodeAt(0) - DEVANAGARI_ZERO_CODE)
  );
}

/**
 * Normalizes text for deterministic substring verification:
 * NFKC normalization, Devanagari-to-ASCII digits, lowercase, collapsed whitespace.
 */
export function normalizeForEvidenceMatch(input: string): string {
  return normalizeDevanagariDigits(input.normalize("NFKC"))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Verifies that `quote` appears verbatim (after whitespace/case/digit normalization)
 * inside `userMessage`, blocking hallucinated facts that were never stated.
 */
export function isEvidenceSubstring(
  userMessage: string,
  quote: string | undefined
): boolean {
  if (!quote) return false;
  const normQuote = normalizeForEvidenceMatch(quote);
  if (normQuote.length === 0) return false;
  const normMsg = normalizeForEvidenceMatch(userMessage);
  return normMsg.includes(normQuote);
}

/**
 * Deterministic post-NLU sanitizer:
 * 1. Validates each extracted fact individually against `UserProfileFactsSchema.shape`
 *    (drops out-of-range values like `age: 400`, negative income, >100% disability).
 * 2. Drops any fact whose `evidence` quote is missing or not a normalized substring
 *    of `userMessage` (anti-hallucination guard).
 * 3. Moves numeric facts with confidence `< 0.5` out of `facts` into
 *    `needsConfirmation[]` so the UI surfaces confirmation chips instead of
 *    silently persisting uncertain guesses.
 */
export function sanitizeExtraction(
  raw: RawFactExtraction,
  userMessage: string
): SanitizedExtraction {
  const facts: UserProfileFacts = {};
  const evidence: Partial<Record<FactKey, string>> = {};
  const confidence: Partial<Record<FactKey, number>> = {};
  const needsConfirmation: NeedsConfirmationItem[] = [];
  const dropped: DroppedFactRecord[] = [];

  const shape = UserProfileFactsSchema.shape;

  for (const [key, rawValue] of Object.entries(raw.facts ?? {})) {
    if (rawValue === undefined || rawValue === null) {
      continue;
    }

    if (!VALID_FACT_KEYS.has(key)) {
      dropped.push({
        fact: key,
        reason: "unknown_fact_key",
        rawValue,
      });
      continue;
    }

    const factKey = key as FactKey;
    const fieldSchema = shape[factKey];
    const parsedField = fieldSchema.safeParse(rawValue);
    if (!parsedField.success || parsedField.data === undefined) {
      dropped.push({
        fact: factKey,
        reason: "range_or_type_invalid",
        rawValue,
      });
      continue;
    }

    const quote = raw.evidence?.[factKey];
    if (!quote || quote.trim().length === 0) {
      dropped.push({
        fact: factKey,
        reason: "missing_evidence",
        rawValue,
      });
      continue;
    }

    if (!isEvidenceSubstring(userMessage, quote)) {
      dropped.push({
        fact: factKey,
        reason: "hallucinated_evidence",
        rawValue,
      });
      continue;
    }

    const rawConf = raw.confidence?.[factKey];
    const clampedConf =
      typeof rawConf === "number" && Number.isFinite(rawConf)
        ? Math.min(1, Math.max(0, rawConf))
        : 1;

    const validatedValue = parsedField.data;

    if (
      typeof validatedValue === "number" &&
      clampedConf < LOW_CONFIDENCE_NUMERIC_THRESHOLD
    ) {
      needsConfirmation.push({
        fact: factKey,
        value: validatedValue,
        confidence: clampedConf,
        evidenceQuote: quote.trim(),
      });
      continue;
    }

    (facts as Record<string, unknown>)[factKey] = validatedValue;
    evidence[factKey] = quote.trim();
    confidence[factKey] = clampedConf;
  }

  return {
    facts,
    evidence,
    confidence,
    needsConfirmation,
    dropped,
  };
}

function describeZodField(schema: z.ZodTypeAny): string {
  const unwrapped =
    schema instanceof z.ZodOptional ? schema.unwrap() : schema;

  if (unwrapped instanceof z.ZodBoolean) {
    return "boolean";
  }
  if (unwrapped instanceof z.ZodNumber) {
    return "number";
  }
  if (unwrapped instanceof z.ZodString) {
    return "string";
  }
  if (unwrapped instanceof z.ZodEnum) {
    return `enum(${unwrapped.options.map((v) => JSON.stringify(v)).join(" | ")})`;
  }
  return "unknown";
}

/**
 * Generates the canonical allowed-facts specification directly from
 * `UserProfileFactsSchema` so the Qwen system prompt can never drift from Zod.
 */
export function describeAllowedFactsForPrompt(): string {
  const lines: string[] = [];
  for (const [key, fieldSchema] of Object.entries(UserProfileFactsSchema.shape)) {
    lines.push(`- ${key}: ${describeZodField(fieldSchema as z.ZodTypeAny)}`);
  }
  return lines.join("\n");
}
