"use client";

import { ArrowRight } from "lucide-react";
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
      className="space-y-2 rounded-xl border border-[var(--color-border-subtle)] border-s-2 border-s-[var(--color-accent-solid)] bg-[var(--color-bg-elevated)] p-3.5"
    >
      <h2
        id="pivots-panel-heading"
        className="text-[0.75rem] font-semibold text-[var(--color-text-heading)]"
      >
        {t(lang, "pivots.heading")}
      </h2>
      <ul className="space-y-2.5">
        {actionable.map((pivot) => {
          const fromName = nameOf(pivot.from);
          const clause = pivot.reason.predicate.citation.clauseId;
          const primaryAlt = pivot.alternatives[0]!;
          const toName = nameOf(primaryAlt.slug);

          return (
            <li key={pivot.from} className="space-y-1.5 text-[0.75rem]">
              <p className="leading-[1.45] text-[var(--color-text-secondary)]">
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
                    className="schemio-btn inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-base)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] transition-colors hover:border-[var(--color-accent-solid)] hover:text-[var(--color-accent-solid)]"
                  >
                    <span>{nameOf(alt.slug)}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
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
