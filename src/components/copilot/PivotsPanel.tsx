"use client";

import { ArrowRightLeft } from "lucide-react";
import type { PivotRecommendation } from "@/lib/engine";
import { t, type Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import type { SchemeRuleDocument } from "@/lib/types/rules";

interface PivotsPanelProps {
  lang: Lang;
  pivots: readonly PivotRecommendation[];
  catalog: readonly SchemeRuleDocument[];
  onJumpToScheme: (slug: string) => void;
}

export function PivotsPanel({
  lang,
  pivots,
  catalog,
  onJumpToScheme,
}: PivotsPanelProps) {
  const actionable = pivots.filter((p) => p.alternatives.length > 0);
  if (actionable.length === 0) return null;

  const catalogMap = new Map(catalog.map((s) => [s.slug, s]));
  const nameOf = (slug: string) => {
    const doc = catalogMap.get(slug);
    return doc ? getLocalizedSchemeName(doc, lang) : slug;
  };

  return (
    <section
      aria-labelledby="pivots-panel-heading"
      className="space-y-2.5 rounded-2xl border border-[var(--color-accent-solid)]/30 bg-[var(--color-accent-solid)]/5 p-3.5"
    >
      <h2
        id="pivots-panel-heading"
        className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
      >
        <ArrowRightLeft
          className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
          aria-hidden="true"
        />
        <span>{t(lang, "pivots.heading")}</span>
      </h2>
      <ul className="space-y-2">
        {actionable.map((pivot) => {
          const fromName = nameOf(pivot.from);
          const clause = pivot.reason.predicate.citation.clauseId;
          const primaryAlt = pivot.alternatives[0];
          const toName = nameOf(primaryAlt.slug);

          return (
            <li
              key={pivot.from}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2 text-[0.8125rem]"
            >
              <p className="min-w-0 flex-1 leading-[1.45] text-[var(--color-text-primary)]">
                {t(lang, "pivots.message", {
                  from: fromName,
                  clause,
                  to: toName,
                })}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {pivot.alternatives.map((alt) => (
                  <button
                    key={alt.slug}
                    type="button"
                    onClick={() => onJumpToScheme(alt.slug)}
                    className="schemio-btn inline-flex min-h-8 cursor-pointer items-center rounded-full border border-[var(--color-accent-solid)]/40 bg-[var(--color-bg-base)] px-2.5 text-[0.75rem] font-semibold text-[var(--color-accent-solid)] hover:bg-[var(--color-accent-solid)] hover:text-[var(--color-text-on-accent)]"
                  >
                    {t(lang, "pivots.viewScheme", { scheme: nameOf(alt.slug) })}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
