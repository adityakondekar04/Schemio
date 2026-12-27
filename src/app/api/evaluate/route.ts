import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  evaluateFactBundle,
  getValidatedDocuments,
  getValidatedQuestions,
  runPersonaSuite,
} from "@/lib/evaluate/runner";
import { fail, ok, parseBody } from "@/lib/http";
import { getActiveSchemes } from "@/lib/schemes/repository";
import {
  UserProfileFactsSchema,
  VALID_FACT_KEYS,
  type FactKey,
} from "@/lib/types/facts";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const EvaluateRequestSchema = z.object({
  facts: UserProfileFactsSchema,
  asked: z
    .array(
      z.string().refine((k) => VALID_FACT_KEYS.has(k), "Invalid fact key.")
    )
    .max(30)
    .optional(),
  maxQuestions: z.number().int().min(0).max(5).optional(),
  language: z.enum(["en", "hi", "mr"]).optional(),
  caregiverMode: z.boolean().optional(),
  today: z
    .string()
    .regex(ISO_DATE_RE, "today must be formatted as YYYY-MM-DD.")
    .optional(),
});

function loadLocalCorpusSchemes(): SchemeRuleDocument[] {
  const docs = getValidatedDocuments();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const schemesDir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(schemesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const loaded: SchemeRuleDocument[] = [];
  for (const file of files) {
    const raw = JSON.parse(readFileSync(path.join(schemesDir, file), "utf8"));
    const parsed = schema.parse(raw);
    if (parsed.tags.includes("demo-unpublished")) {
      continue;
    }
    loaded.push(parsed);
  }
  return loaded;
}

async function resolveEvaluationSchemes(): Promise<{
  schemes: SchemeRuleDocument[];
  source: "database" | "corpus";
}> {
  try {
    const records = await getActiveSchemes();
    if (records.length > 0) {
      return {
        schemes: records.map((r) => r.doc),
        source: "database",
      };
    }
  } catch {
    // Fall back to the validated static JSON corpus when DB is unavailable
    // (e.g. local offline CI or unseeded environments).
  }

  return {
    schemes: loadLocalCorpusSchemes(),
    source: "corpus",
  };
}

function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (!raw) {
    return new Date();
  }
  if (!ISO_DATE_RE.test(raw)) {
    return null;
  }
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * GET /api/evaluate
 * Runs the deterministic 5-persona QA suite against active versioned schemes
 * and returns accuracy, citation recall, false-positive count, and action plans.
 * Optional query param: `?date=YYYY-MM-DD` for deterministic deadline testing.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawDate = searchParams.get("date")?.trim();
  const today = parseOptionalDate(rawDate);

  if (!today) {
    return fail(
      "INVALID_DATE",
      'Query parameter "date" must be a valid YYYY-MM-DD ISO date.',
      400
    );
  }

  const { schemes, source } = await resolveEvaluationSchemes();
  const report = runPersonaSuite(schemes, { today });

  return ok({
    source,
    ...report,
  });
}

/**
 * POST /api/evaluate
 * Evaluates a Zod-validated `UserProfileFacts` payload deterministically against
 * all active schemes, returning proof traces, adaptive next questions, pivots,
 * and DAG action plans.
 */
export async function POST(req: Request) {
  const parsed = await parseBody(req, EvaluateRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const today = parseOptionalDate(parsed.data.today);
  if (!today) {
    return fail(
      "INVALID_DATE",
      'Field "today" must be a valid YYYY-MM-DD ISO date.',
      400
    );
  }

  const { schemes, source } = await resolveEvaluationSchemes();
  const docs = getValidatedDocuments();
  const questions = getValidatedQuestions();

  const result = evaluateFactBundle(
    parsed.data.facts,
    schemes,
    docs,
    questions,
    today,
    {
      asked: parsed.data.asked as FactKey[] | undefined,
      maxQuestions: parsed.data.maxQuestions,
      language: parsed.data.language,
      caregiverMode: parsed.data.caregiverMode,
    }
  );

  return ok({
    source,
    evaluatedAt: today.toISOString(),
    ...result,
  });
}
