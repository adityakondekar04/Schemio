import { fail, ok } from "@/lib/http";
import { getActiveSchemes, getSchemeBySlug } from "@/lib/schemes/repository";
import { collectPredicates } from "@/lib/types/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function summarizeRecord(record: Awaited<ReturnType<typeof getActiveSchemes>>[number]) {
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
    requiredDocuments: record.doc.requiredDocuments,
    alternativeSchemeSlugs: record.doc.alternativeSchemeSlugs,
    predicateCount: predicates.length,
    unverifiedCitationCount: unverifiedCount,
    rules: record.doc.rules,
  };
}

/**
 * GET /api/schemes
 * - Default: returns all active schemes (highest active version per slug)
 * - `?slug=<slug>`: returns the latest active version of one scheme
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug")?.trim();

  if (slug) {
    const record = await getSchemeBySlug(slug, { includeInactive: false });
    if (!record) {
      return fail("NOT_FOUND", `Active scheme "${slug}" not found.`, 404);
    }
    return ok({ scheme: summarizeRecord(record) });
  }

  const records = await getActiveSchemes();
  return ok({
    count: records.length,
    schemes: records.map(summarizeRecord),
  });
}
