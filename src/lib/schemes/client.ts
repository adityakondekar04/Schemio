import type { ApplicationMode } from "@/lib/types/documents";
import type { Lang } from "@/lib/i18n";
import type { RuleExpression, SchemeRuleDocument } from "@/lib/types/rules";

export interface ApiSchemeSummary {
  id: string;
  slug: string;
  name: string;
  localizedNames: {
    hi: string;
    mr: string;
  };
  department: string;
  level: "central" | "state";
  state: string | null;
  version: number;
  isActive: boolean;
  lastVerifiedDate: string;
  benefitSummary: string;
  applicationMode: ApplicationMode;
  officialPortalUrl: string;
  deadline: {
    type: "rolling" | "fixed";
    date?: string;
    label: string;
  } | null;
  tags: string[];
  isDemo: boolean;
  metadata?: Record<string, unknown>;
  requiredDocuments: string[];
  alternativeSchemeSlugs: string[];
  predicateCount: number;
  unverifiedCitationCount: number;
  rules: RuleExpression;
}

const CACHE_TTL_MS = 60_000;

interface SchemeCacheEntry {
  schemes: SchemeRuleDocument[];
  fetchedAt: number;
}

let cachedEntry: SchemeCacheEntry | null = null;
let inFlightPromise: Promise<SchemeRuleDocument[]> | null = null;

/**
 * Maps an API scheme summary returned by `GET /api/schemes` back into the
 * pure `SchemeRuleDocument` contract consumed by `evaluateSchemes`,
 * `findPivots`, and `buildActionPlan` in the browser.
 */
export function mapApiSchemeToRuleDocument(
  summary: ApiSchemeSummary
): SchemeRuleDocument {
  return {
    slug: summary.slug,
    name: summary.name,
    localizedNames: summary.localizedNames,
    department: summary.department,
    level: summary.level,
    ...(summary.state ? { state: summary.state } : {}),
    version: summary.version,
    lastVerifiedDate: summary.lastVerifiedDate,
    benefitSummary: summary.benefitSummary,
    applicationMode: summary.applicationMode,
    officialPortalUrl: summary.officialPortalUrl,
    ...(summary.deadline ? { deadline: summary.deadline } : {}),
    tags: summary.tags,
    ...(summary.metadata || summary.isDemo
      ? {
          metadata: {
            ...(summary.metadata ?? {}),
            ...(summary.isDemo ? { isDemo: true } : {}),
          },
        }
      : {}),
    rules: summary.rules,
    requiredDocuments: summary.requiredDocuments,
    alternativeSchemeSlugs: summary.alternativeSchemeSlugs,
  };
}

/** Maps canonical ApplicationMode values to short display mode labels. */
export function mapApplicationMode(
  mode: ApplicationMode
): "Online" | "Hybrid" | "1 Visit" {
  switch (mode) {
    case "online_only":
      return "Online";
    case "hybrid":
      return "Hybrid";
    case "in_person_required":
      return "1 Visit";
  }
}

/** Picks the scheme display name for the active language, falling back to EN. */
export function getLocalizedSchemeName(
  scheme: Pick<SchemeRuleDocument, "name" | "localizedNames">,
  lang: Lang
): string {
  if (lang === "hi") return scheme.localizedNames.hi || scheme.name;
  if (lang === "mr") return scheme.localizedNames.mr || scheme.name;
  return scheme.name;
}

/** Clears the module-level schemes cache (useful for tests or manual refresh). */
export function clearSchemeCache(): void {
  cachedEntry = null;
  inFlightPromise = null;
}

/**
 * Fetches active schemes from `GET /api/schemes` with a 60s module-level cache
 * and in-flight request deduplication so Hero, Co-Pilot, and Dashboard share
 * a single round-trip. Failed requests are never cached.
 */
export async function fetchActiveSchemes(options?: {
  force?: boolean;
}): Promise<SchemeRuleDocument[]> {
  const force = options?.force === true;
  if (!force && cachedEntry && Date.now() - cachedEntry.fetchedAt < CACHE_TTL_MS) {
    return cachedEntry.schemes;
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const promise = (async () => {
    const res = await fetch("/api/schemes", {
      method: "GET",
      cache: force ? "no-store" : "default",
      headers: { Accept: "application/json" },
    });

    const json = (await res.json().catch(() => null)) as
      | { ok: true; data: { schemes: ApiSchemeSummary[] } }
      | { ok: false; error?: { message?: string } }
      | null;

    if (!res.ok || !json || !json.ok || !Array.isArray(json.data?.schemes)) {
      const msg =
        json && !json.ok && json.error?.message
          ? json.error.message
          : `Failed to fetch schemes (HTTP ${res.status})`;
      throw new Error(msg);
    }

    const mapped = json.data.schemes.map(mapApiSchemeToRuleDocument);
    cachedEntry = { schemes: mapped, fetchedAt: Date.now() };
    return mapped;
  })();

  inFlightPromise = promise;
  try {
    return await promise;
  } finally {
    if (inFlightPromise === promise) {
      inFlightPromise = null;
    }
  }
}
