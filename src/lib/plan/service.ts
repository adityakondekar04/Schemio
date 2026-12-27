import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { sha256Hex } from "@/lib/auth/crypto";
import { buildActionPlan, evaluateSchemes } from "@/lib/engine";
import type { ActionPlan, SchemeEvaluation } from "@/lib/engine/types";
import type { Lang } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { getActiveSchemes, getDocumentDag } from "@/lib/schemes/repository";
import type { DocumentsMap } from "@/lib/types/documents";
import {
  UserProfileFactsSchema,
  type FactKey,
  type FactProvenanceMap,
  type UserProfileFacts,
} from "@/lib/types/facts";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";
import {
  PLAN_TOKEN_RE,
  type StoredApprovedFactsPayload,
  type VerifiedPlanPayload,
  type VerifiedPlanSchemeSummary,
} from "./types";

/**
 * Generates a 128-bit CSPRNG capability token encoded as URL-safe base64.
 * Callers must NEVER log raw tokens to stdout, telemetry, or error messages.
 */
export function generateChecklistToken(): string {
  return randomBytes(16).toString("base64url");
}

/**
 * Validates that a token conforms to the expected capability-URL alphabet and length.
 */
export function isValidChecklistToken(token: string | null | undefined): token is string {
  if (!token || typeof token !== "string") return false;
  return PLAN_TOKEN_RE.test(token);
}

/**
 * Strictly allowlists canonical eligibility facts, stripping any accidental
 * PII keys (names, emails, phones, addresses) before persisting a capability URL payload.
 */
export function stripPiiFromFacts(rawFacts: unknown): UserProfileFacts {
  const parsed = UserProfileFactsSchema.safeParse(rawFacts);
  if (!parsed.success) {
    throw new Error("Approved facts failed canonical schema validation.");
  }
  const clean: UserProfileFacts = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined && value !== null) {
      (clean as Record<string, unknown>)[key] = value;
    }
  }
  return clean;
}

/**
 * Computes a deterministic SHA-256 hex digest over canonical facts sorted by key.
 * Guarantees idempotent approval detection regardless of JSON key ordering.
 */
export function computeFactsDigest(facts: Readonly<UserProfileFacts>): string {
  const entries = Object.entries(facts)
    .filter(([, value]) => value !== undefined && value !== null)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return sha256Hex(JSON.stringify(entries));
}

function loadFallbackActiveSchemes(): SchemeRuleDocument[] {
  const docs = getDocumentDag();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const dir = path.resolve(process.cwd(), "src/data/schemes");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const schemes: SchemeRuleDocument[] = [];
  for (const file of files) {
    const raw = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    const parsed = schema.parse(raw);
    if (
      parsed.metadata?.isDemo === true ||
      parsed.tags.includes("demo-unpublished")
    ) {
      continue;
    }
    schemes.push(parsed);
  }
  return schemes;
}

/**
 * Loads current active non-demo schemes from Neon DB, falling back to the
 * validated local JSON corpus only when the database registry is empty/unavailable.
 */
export async function resolveActiveSchemesForPlan(): Promise<SchemeRuleDocument[]> {
  try {
    const records = await getActiveSchemes({ includeDemo: false });
    if (records.length > 0) {
      return records.map((r) => r.doc);
    }
  } catch {
    // Fall back to validated static corpus if DB schemes aren't seeded yet
  }
  return loadFallbackActiveSchemes();
}

export interface BuiltAuditPayload {
  approvedFactsPayload: StoredApprovedFactsPayload;
  schemeVersions: Record<string, number>;
  verdictsTrace: SchemeEvaluation[];
  actionPlans: ActionPlan[];
  schemeSummaries: VerifiedPlanSchemeSummary[];
}

/**
 * Pure deterministic server-side audit builder:
 * 1. Re-evaluates every active scheme from scratch using `approvedFacts`.
 * 2. Builds ordered DAG action plans for every `ELIGIBLE` and `INSUFFICIENT_INFO` scheme.
 * 3. Stamps every approved fact as `user_verified` and records exact scheme versions.
 */
export function buildVerifiedPlanAudit(params: {
  approvedFacts: UserProfileFacts;
  priorProvenance?: FactProvenanceMap;
  schemes: readonly SchemeRuleDocument[];
  docs: Readonly<DocumentsMap>;
  language: Lang;
  caregiverMode: boolean;
  now: Date;
}): BuiltAuditPayload {
  const {
    approvedFacts,
    priorProvenance,
    schemes,
    docs,
    language,
    caregiverMode,
    now,
  } = params;

  const cleanFacts = stripPiiFromFacts(approvedFacts);
  const nowIso = now.toISOString();

  const verifiedProvenance: FactProvenanceMap = {};
  for (const [key, value] of Object.entries(cleanFacts)) {
    const factKey = key as FactKey;
    const prev = priorProvenance?.[factKey];
    verifiedProvenance[factKey] = {
      value,
      source: "user_verified",
      ...(prev?.evidenceQuote ? { evidenceQuote: prev.evidenceQuote } : {}),
      ...(prev?.confidence !== undefined ? { confidence: prev.confidence } : {}),
      ...(prev?.note ? { note: prev.note } : {}),
      updatedAt: nowIso,
    };
  }

  const evaluations = evaluateSchemes(cleanFacts, schemes);
  const schemeMap = new Map<string, SchemeRuleDocument>();
  const schemeVersions: Record<string, number> = {};

  for (const scheme of schemes) {
    schemeMap.set(scheme.slug, scheme);
    schemeVersions[scheme.slug] = scheme.version;
  }

  const actionPlans: ActionPlan[] = [];
  const schemeSummaries: VerifiedPlanSchemeSummary[] = [];

  for (const evaluation of evaluations) {
    const scheme = schemeMap.get(evaluation.slug);
    if (!scheme) continue;

    schemeSummaries.push({
      slug: scheme.slug,
      name: scheme.name,
      localizedNames: scheme.localizedNames,
      benefitSummary: scheme.benefitSummary,
      level: scheme.level,
      state: scheme.state ?? null,
      verdict: evaluation.verdict,
      officialPortalUrl: scheme.officialPortalUrl,
      applicationMode: scheme.applicationMode,
      deadline: scheme.deadline ?? null,
      lastVerifiedDate: scheme.lastVerifiedDate,
      version: scheme.version,
    });

    if (
      evaluation.verdict === "ELIGIBLE" ||
      evaluation.verdict === "INSUFFICIENT_INFO"
    ) {
      actionPlans.push(buildActionPlan(scheme, cleanFacts, docs, now));
    }
  }

  return {
    approvedFactsPayload: {
      facts: cleanFacts,
      provenance: verifiedProvenance,
      digest: computeFactsDigest(cleanFacts),
      language,
      caregiverMode,
    },
    schemeVersions,
    verdictsTrace: evaluations,
    actionPlans,
    schemeSummaries,
  };
}

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function parseLanguage(value: unknown): Lang {
  return value === "hi" || value === "mr" ? value : "en";
}

/**
 * Extracts stored facts and optional digest from `verified_plans.approved_facts_json`,
 * handling both the wrapped `StoredApprovedFactsPayload` shape and flat fact objects.
 */
export function unpackApprovedFactsJson(raw: unknown): StoredApprovedFactsPayload {
  const obj = asObject(raw);
  const hasWrapper =
    "facts" in obj && typeof obj.facts === "object" && obj.facts !== null;

  const facts = stripPiiFromFacts(hasWrapper ? obj.facts : obj);
  const provenance =
    hasWrapper && obj.provenance && typeof obj.provenance === "object"
      ? (obj.provenance as FactProvenanceMap)
      : {};
  const digest =
    hasWrapper && typeof obj.digest === "string"
      ? obj.digest
      : computeFactsDigest(facts);
  const language = parseLanguage(hasWrapper ? obj.language : "en");
  const caregiverMode = hasWrapper && obj.caregiverMode === true;

  return { facts, provenance, digest, language, caregiverMode };
}

/**
 * Builds the canonical public URL for a verified action plan token.
 */
export function buildPlanUrl(token: string): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  return `${base}/plan/${token}`;
}

/**
 * Direct repository lookup for a verified plan by its capability token.
 * Used by both `GET /api/plan/[token]` and the `/plan/[token]` Server Component.
 * Returns `null` identically for malformed and unknown tokens to prevent probing.
 */
export async function getVerifiedPlanByToken(
  token: string
): Promise<VerifiedPlanPayload | null> {
  if (!isValidChecklistToken(token)) {
    return null;
  }

  const record = await prisma.verifiedPlan.findUnique({
    where: { checklistToken: token },
    select: {
      id: true,
      approvedFactsJson: true,
      schemeVersionsJson: true,
      verdictsTraceJson: true,
      actionPlansJson: true,
      approvedAt: true,
    },
  });

  if (!record) {
    return null;
  }

  const unpacked = unpackApprovedFactsJson(record.approvedFactsJson);
  const verdictsTrace = Array.isArray(record.verdictsTraceJson)
    ? (record.verdictsTraceJson as unknown as SchemeEvaluation[])
    : [];
  const actionPlans = Array.isArray(record.actionPlansJson)
    ? (record.actionPlansJson as unknown as ActionPlan[])
    : [];
  const schemeVersionsRaw = asObject(record.schemeVersionsJson);
  const schemeVersions: Record<string, number> = {};
  for (const [k, v] of Object.entries(schemeVersionsRaw)) {
    if (typeof v === "number") schemeVersions[k] = v;
  }

  // Hydrate display metadata from the active registry / fallback corpus so
  // historical plans remain rich while strictly honoring the recorded verdicts & versions.
  const catalog = await resolveActiveSchemesForPlan();
  const catalogMap = new Map<string, SchemeRuleDocument>(
    catalog.map((s) => [s.slug, s])
  );

  const schemes: VerifiedPlanSchemeSummary[] = verdictsTrace.map((trace) => {
    const scheme = catalogMap.get(trace.slug);
    if (scheme) {
      return {
        slug: scheme.slug,
        name: scheme.name,
        localizedNames: scheme.localizedNames,
        benefitSummary: scheme.benefitSummary,
        level: scheme.level,
        state: scheme.state ?? null,
        verdict: trace.verdict,
        officialPortalUrl: scheme.officialPortalUrl,
        applicationMode: scheme.applicationMode,
        deadline: scheme.deadline ?? null,
        lastVerifiedDate: scheme.lastVerifiedDate,
        version: schemeVersions[trace.slug] ?? trace.version,
      };
    }

    return {
      slug: trace.slug,
      name: trace.slug,
      localizedNames: { hi: trace.slug, mr: trace.slug },
      benefitSummary: "",
      level: "central",
      state: null,
      verdict: trace.verdict,
      officialPortalUrl: "https://www.india.gov.in",
      applicationMode: "hybrid",
      deadline: null,
      lastVerifiedDate: record.approvedAt.toISOString().slice(0, 10),
      version: schemeVersions[trace.slug] ?? trace.version,
    };
  });

  return {
    planId: record.id,
    approvedFacts: unpacked.facts,
    approvedProvenance: unpacked.provenance,
    schemes,
    verdictsTrace,
    actionPlans,
    auditLog: {
      approvedAt: record.approvedAt.toISOString(),
      schemeVersions,
    },
    language: unpacked.language,
    caregiverMode: unpacked.caregiverMode,
  };
}
