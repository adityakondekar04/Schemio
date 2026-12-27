import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SchemeDetailView } from "@/components/schemes/SchemeDetailView";
import { getSessionUser } from "@/lib/auth/session";
import { buildActionPlan, evaluateScheme } from "@/lib/engine";
import { profileToFacts } from "@/lib/facts/profileToFacts";
import type { Lang } from "@/lib/i18n";
import { resolveActiveSchemesForPlan } from "@/lib/plan/service";
import { prisma } from "@/lib/prisma";
import { getSchemeGuide } from "@/lib/schemes/guides";
import { getDocumentDag, getSchemeBySlug } from "@/lib/schemes/repository";
import { DEFAULT_PROFILE, type DashboardProfile } from "@/lib/types/profile";
import type { SchemeRuleDocument } from "@/lib/types/rules";

export const dynamic = "force-dynamic";

async function loadScheme(slug: string): Promise<SchemeRuleDocument | null> {
  try {
    const dbRecord = await getSchemeBySlug(slug, { includeInactive: false });
    if (dbRecord) return dbRecord.doc;
  } catch {
    // Fall back to validated corpus below
  }

  const all = await resolveActiveSchemesForPlan();
  return all.find((s) => s.slug === slug) ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const scheme = await loadScheme(slug);
  if (!scheme) {
    return { title: "Scheme not found — Schemio" };
  }
  return {
    title: `${scheme.name} — Schemio`,
    description: scheme.benefitSummary,
  };
}

export default async function SchemeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const scheme = await loadScheme(slug);
  if (!scheme) {
    notFound();
  }

  const user = await getSessionUser().catch(() => null);
  let profile: DashboardProfile = DEFAULT_PROFILE;
  let initialLang: Lang = "en";

  if (user) {
    const row = await prisma.userProfile
      .findUnique({
        where: { userId: user.id },
        select: { profileJson: true, preferencesJson: true },
      })
      .catch(() => null);

    if (row?.profileJson && typeof row.profileJson === "object") {
      profile = {
        ...DEFAULT_PROFILE,
        ...(row.profileJson as Partial<DashboardProfile>),
        name: user.name,
      };
    }
    const prefs = row?.preferencesJson as { language?: string } | null;
    if (prefs?.language === "hi" || prefs?.language === "mr") {
      initialLang = prefs.language;
    } else if (profile.language === "hi" || profile.language === "mr") {
      initialLang = profile.language;
    }
  }

  const { facts } = profileToFacts(profile);
  const docs = getDocumentDag();
  const evaluation = evaluateScheme(facts, scheme);
  const actionPlan = buildActionPlan(scheme, facts, docs, new Date());
  const guide = getSchemeGuide(scheme);

  return (
    <SchemeDetailView
      scheme={scheme}
      guide={guide}
      evaluation={evaluation}
      actionPlan={actionPlan}
      initialLang={initialLang}
      isAuthenticated={Boolean(user)}
    />
  );
}
