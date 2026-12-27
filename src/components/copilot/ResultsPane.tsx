"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { AlertCircle, ArrowRight, ExternalLink, RotateCcw } from "lucide-react";
import type { PivotRecommendation, SchemeEvaluation } from "@/lib/engine";
import { t, type Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import type {
  FactKey,
  FactProvenanceMap,
  UserProfileFacts,
} from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  canProceedToReview,
  computeVerdictCounts,
} from "./copilot-state";
import { FactsPanel } from "./FactsPanel";
import { PivotsPanel } from "./PivotsPanel";
import { SchemeList, type SchemeFilter } from "./SchemeList";

interface ResultsPaneProps {
  lang: Lang;
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  schemes: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  schemesLoading: boolean;
  schemesError: string | null;
  pivots: readonly PivotRecommendation[];
  readyForReview: boolean;
  busy: boolean;
  highlightedSlug?: string | null;
  onInspectScheme: (slug: string) => void;
  onEditFact: (fact: FactKey, value: unknown) => Promise<void>;
  onRemoveFact: (fact: FactKey) => Promise<void>;
  onReloadSchemes: () => Promise<void>;
}

export function ResultsPane({
  lang,
  facts,
  provenance,
  schemes,
  catalog,
  schemesLoading,
  schemesError,
  pivots,
  readyForReview,
  busy,
  highlightedSlug,
  onInspectScheme,
  onEditFact,
  onRemoveFact,
  onReloadSchemes,
}: ResultsPaneProps) {
  const [filter, setFilter] = useState<SchemeFilter>("all");
  const canReview = canProceedToReview(readyForReview, schemes);
  const counts = computeVerdictCounts(schemes);

  // If a highlighted scheme is requested from chat/pivots, ensure filter doesn't hide it
  useEffect(() => {
    if (!highlightedSlug) return;
    setFilter("all");
  }, [highlightedSlug]);

  const filterOptions: { key: SchemeFilter; label: string; count: number }[] = [
    { key: "all", label: t(lang, "dossier.filterAll"), count: schemes.length },
    {
      key: "ELIGIBLE",
      label: t(lang, "verdict.eligible"),
      count: counts.eligible,
    },
    {
      key: "INSUFFICIENT_INFO",
      label: t(lang, "verdict.needsInfo"),
      count: counts.needsInfo,
    },
    {
      key: "INELIGIBLE",
      label: t(lang, "verdict.ineligible"),
      count: counts.ineligible,
    },
  ];

  return (
    <section
      aria-label={t(lang, "schemes.heading")}
      className="flex h-full min-h-0 flex-col bg-[var(--color-bg-rail)]"
    >
      {/* Top verdict filter strip when evaluations exist */}
      {schemes.length > 0 && (
        <div className="shrink-0 border-b border-[var(--color-border-hairline)] px-4 py-2.5">
          <div
            role="group"
            aria-label={t(lang, "schemes.heading")}
            className="no-scrollbar flex items-center gap-1 overflow-x-auto"
          >
            {filterOptions.map((opt) => {
              const active = filter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(opt.key)}
                  className={`schemio-btn relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[0.75rem] font-medium transition-colors ${
                    active
                      ? "text-[var(--color-text-heading)]"
                      : "text-[var(--color-text-placeholder)] hover:text-[var(--color-text-secondary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="dossier-filter-pill"
                      aria-hidden="true"
                      transition={{ type: "spring", duration: 0.28, bounce: 0.14 }}
                      className="absolute inset-0 rounded-full bg-[var(--color-bg-elevated)] shadow-[var(--shadow-dash-surface)]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                  <span className="relative z-10 tabular-nums opacity-65">
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Independently scrollable dossier body */}
      <div
        tabIndex={0}
        className="schemio-scroll flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3.5 focus:outline-none"
      >
        <FactsPanel
          lang={lang}
          facts={facts}
          provenance={provenance}
          disabled={busy}
          onEditFact={onEditFact}
          onRemoveFact={onRemoveFact}
        />

        {schemesError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-3.5 py-2.5 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{schemesError}</span>
            </span>
            <button
              type="button"
              onClick={() => void onReloadSchemes()}
              className="schemio-btn inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-text-error)]/40 bg-[var(--color-bg-elevated)] px-3 text-[0.75rem] font-semibold"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t(lang, "chat.retry")}</span>
            </button>
          </div>
        )}

        {schemes.length === 0 ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                {t(lang, "dossier.catalogTitle")}
              </h2>
              <p className="text-[0.75rem] leading-[1.5] text-[var(--color-text-secondary)]">
                {t(lang, "dossier.catalogHint", {
                  count: catalog.length || 9,
                })}
              </p>
            </div>

            {schemesLoading && catalog.length === 0 ? (
              <div className="space-y-2" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-[var(--color-bg-elevated)]"
                  />
                ))}
              </div>
            ) : (
              <ul className="divide-y divide-[var(--color-border-hairline)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
                {catalog.map((doc) => (
                  <li
                    key={doc.slug}
                    className="flex items-start justify-between gap-2.5 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                        {getLocalizedSchemeName(doc, lang)}
                      </p>
                      <p className="truncate text-[0.6875rem] text-[var(--color-text-secondary)]">
                        {doc.level === "central"
                          ? t(lang, "scheme.levelCentral")
                          : doc.state ?? t(lang, "scheme.levelState")}
                        {" · "}
                        {doc.lastVerifiedDate}
                      </p>
                    </div>
                    <a
                      href={doc.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${getLocalizedSchemeName(doc, lang)} — ${t(
                        lang,
                        "scheme.officialPortal"
                      )}`}
                      className="schemio-btn grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--color-text-placeholder)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <PivotsPanel
              lang={lang}
              pivots={pivots}
              catalog={catalog}
              onJumpToScheme={onInspectScheme}
            />
            <SchemeList
              lang={lang}
              schemes={schemes}
              catalog={catalog}
              loading={schemesLoading}
              filter={filter}
              highlightedSlug={highlightedSlug}
            />
          </>
        )}
      </div>

      {/* Clean sticky footer CTA */}
      <footer className="shrink-0 border-t border-[var(--color-border-hairline)] bg-[var(--color-bg-rail)] px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3">
        {canReview ? (
          <Link
            href="/copilot/review"
            className="schemio-btn flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-accent-solid)] px-4 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] no-underline shadow-[var(--shadow-btn-primary)] hover:bg-[var(--color-accent-solid-hover)]"
          >
            <span>{t(lang, "review.cta")}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <p className="text-center text-[0.75rem] text-[var(--color-text-secondary)]">
            {t(lang, "review.ctaHint")}
          </p>
        )}
      </footer>
    </section>
  );
}
