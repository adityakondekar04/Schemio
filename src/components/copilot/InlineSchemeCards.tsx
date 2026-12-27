"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import type { SchemeEvaluation } from "@/lib/engine";
import type { Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import type { SchemeRuleDocument } from "@/lib/types/rules";

interface InlineSchemeCardsProps {
  lang: Lang;
  eligibleSlugs: readonly string[];
  nearMatchSlugs: readonly string[];
  selectedSchemeSlug: string | null;
  evaluations: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  busy: boolean;
  onSelectScheme: (slug: string) => void;
}

const COPY: Record<
  Lang,
  {
    eligibleHeading: string;
    nearMatchHeading: string;
    eligibleBadge: string;
    needsInfoBadge: string;
    docsRequired: string;
    officialPortal: string;
    prepareDocs: string;
    selectedDocs: string;
    explore: string;
  }
> = {
  en: {
    eligibleHeading: "Matching schemes",
    nearMatchHeading: "Possible schemes — answer one more detail to confirm",
    eligibleBadge: "Eligible",
    needsInfoBadge: "Needs info",
    docsRequired: "docs",
    officialPortal: "Portal",
    prepareDocs: "Prepare documents",
    selectedDocs: "Selected",
    explore: "Details",
  },
  hi: {
    eligibleHeading: "पात्र योजनाएँ",
    nearMatchHeading: "संभावित योजनाएँ — पुष्टि के लिए एक जानकारी और दें",
    eligibleBadge: "पात्र",
    needsInfoBadge: "जानकारी बाकी",
    docsRequired: "दस्तावेज़",
    officialPortal: "पोर्टल",
    prepareDocs: "दस्तावेज़ तैयार करें",
    selectedDocs: "चयनित",
    explore: "विवरण",
  },
  mr: {
    eligibleHeading: "पात्र योजना",
    nearMatchHeading: "संभाव्य योजना — खात्रीसाठी आणखी एक माहिती द्या",
    eligibleBadge: "पात्र",
    needsInfoBadge: "माहिती बाकी",
    docsRequired: "कागदपत्रे",
    officialPortal: "पोर्टल",
    prepareDocs: "कागदपत्रे तयार करा",
    selectedDocs: "निवडले",
    explore: "तपशील",
  },
};

export function InlineSchemeCards({
  lang,
  eligibleSlugs,
  nearMatchSlugs,
  selectedSchemeSlug,
  evaluations,
  catalog,
  busy,
  onSelectScheme,
}: InlineSchemeCardsProps) {
  const copy = COPY[lang] ?? COPY.en;
  const catalogMap = new Map(catalog.map((s) => [s.slug, s]));
  const evalMap = new Map(evaluations.map((e) => [e.slug, e]));

  // Deduplicate slugs defensively
  const uniqueSlugs = Array.from(
    new Set(eligibleSlugs.length > 0 ? eligibleSlugs : nearMatchSlugs)
  ).slice(0, eligibleSlugs.length > 0 ? 4 : 2);

  if (uniqueSlugs.length === 0) return null;

  const isEligibleList = eligibleSlugs.length > 0;

  return (
    <div className="mt-4 space-y-2.5">
      <div className="flex items-center gap-1.5 text-[0.75rem] font-semibold text-[var(--color-text-secondary)]">
        <Sparkles
          className="h-3.5 w-3.5 text-[var(--color-accent-solid)]"
          aria-hidden="true"
        />
        <span>{isEligibleList ? copy.eligibleHeading : copy.nearMatchHeading}</span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {uniqueSlugs.map((slug) => {
          const doc = catalogMap.get(slug);
          const ev = evalMap.get(slug);
          if (!doc) return null;

          const name = getLocalizedSchemeName(doc, lang);
          const isEligible = ev?.verdict === "ELIGIBLE";
          const isSelected = selectedSchemeSlug === slug;
          const topReasons = (ev?.passed ?? [])
            .map((p) => p.predicate.citation.summary)
            .slice(0, 2);

          return (
            <div
              key={slug}
              className={`flex flex-col justify-between rounded-[18px] border p-3.5 transition-colors ${
                isSelected
                  ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)]/[0.05]"
                  : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] shadow-[var(--shadow-dash-surface)] hover:border-[var(--color-border-strong)]"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 text-[0.875rem] font-semibold leading-snug text-[var(--color-text-heading)]">
                    {name}
                  </h3>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${
                      isEligible
                        ? "bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                        : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {isEligible ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <HelpCircle className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>
                      {isEligible ? copy.eligibleBadge : copy.needsInfoBadge}
                    </span>
                  </span>
                </div>

                <p className="mt-1.5 text-[0.8125rem] leading-snug text-[var(--color-text-secondary)]">
                  {doc.benefitSummary}
                </p>

                {/* Crisp qualification tags */}
                {topReasons.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {topReasons.map((reason, idx) => (
                      <span
                        key={idx}
                        className="inline-flex max-w-full items-center truncate rounded-md bg-[var(--color-bg-base)] px-2 py-0.5 text-[0.6875rem] text-[var(--color-text-secondary)]"
                        title={reason}
                      >
                        ✓ {reason}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[0.75rem] text-[var(--color-text-secondary)]">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {doc.requiredDocuments.length} {copy.docsRequired}
                    </span>
                  </span>
                  {doc.deadline?.label && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <CalendarClock
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{doc.deadline.label}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border-hairline)] pt-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectScheme(slug)}
                  className="schemio-btn inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[var(--color-accent-solid)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)] transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <span>{isSelected ? copy.selectedDocs : copy.prepareDocs}</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>

                <Link
                  href={`/schemes/${slug}`}
                  className="schemio-btn inline-flex min-h-8 items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
                >
                  {copy.explore}
                </Link>

                <a
                  href={doc.officialPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ms-auto inline-flex min-h-7 items-center gap-0.5 text-[0.75rem] font-medium text-[var(--color-accent-solid)] no-underline hover:underline"
                >
                  <span>{copy.officialPortal}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
