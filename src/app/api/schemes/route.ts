import { timingSafeEqualString } from "@/lib/auth/crypto";
import { fail, ok } from "@/lib/http";
import { getActiveSchemes, getSchemeBySlug } from "@/lib/schemes/repository";
import { collectPredicates } from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_CACHE_HEADER =
  "public, s-maxage=60, stale-while-revalidate=300";
const PRIVATE_NO_STORE_HEADER = "private, no-store";

function isAuthorizedAdmin(req: Request): boolean {
  const configured = process.env.ADMIN_TRIGGER_SECRET?.trim();
  const provided = req.headers.get("x-admin-secret")?.trim();
  if (!configured || !provided) {
    return false;
  }
  return timingSafeEqualString(provided, configured);
}

function summarizeRecord(
  record: Awaited<ReturnType<typeof getActiveSchemes>>[number]
) {
  const predicates = collectPredicates(record.doc.rules);
  const unverifiedCount = predicates.filter(
    (p) => p.predicate.citation.unverified === true
  ).length;

  return {
    id: record.id,
    slug: record.slug,
    name: record.doc.name,
    localizedNames: record.doc.localizedNames,
    department: record.doc.department,
    level: record.doc.level,
    state: record.doc.state ?? null,
    version: record.version,
    isActive: record.isActive,
    lastVerifiedDate: record.lastVerifiedDate,
    benefitSummary: record.doc.benefitSummary,
    applicationMode: record.doc.applicationMode,
    officialPortalUrl: record.doc.officialPortalUrl,
    deadline: record.doc.deadline ?? null,
    tags: record.doc.tags,
    isDemo: record.doc.metadata?.isDemo === true,
    ...(record.doc.metadata ? { metadata: record.doc.metadata } : {}),
    requiredDocuments: record.doc.requiredDocuments,
    alternativeSchemeSlugs: record.doc.alternativeSchemeSlugs,
    predicateCount: predicates.length,
    unverifiedCitationCount: unverifiedCount,
    rules: record.doc.rules,
  };
}

/**
 * GET /api/schemes
 * - Default: returns active non-demo schemes with public CDN caching headers.
 * - `?includeDemo=1`: requires valid `x-admin-secret` header (timing-safe check).
 * - `?slug=<slug>`: returns the latest active version of one scheme.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug")?.trim();
  const includeDemo = searchParams.get("includeDemo") === "1";

  if (includeDemo && !isAuthorizedAdmin(req)) {
    return fail(
      "FORBIDDEN",
      "Valid admin secret required to include demo schemes.",
      403
    );
  }

  const cacheControl = includeDemo
    ? PRIVATE_NO_STORE_HEADER
    : PUBLIC_CACHE_HEADER;

  if (slug) {
    const record = await getSchemeBySlug(slug, { includeInactive: includeDemo });
    if (
      !record ||
      (!includeDemo &&
        (record.doc.metadata?.isDemo === true ||
          record.doc.tags.includes("demo-unpublished")))
    ) {
      return fail("NOT_FOUND", `Active scheme "${slug}" not found.`, 404);
    }
    return ok(
      { scheme: summarizeRecord(record) },
      { headers: { "Cache-Control": cacheControl } }
    );
  }

  const records = await getActiveSchemes({ includeDemo });
  return ok(
    {
      count: records.length,
      schemes: records.map(summarizeRecord),
    },
    { headers: { "Cache-Control": cacheControl } }
  );
}
