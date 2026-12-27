"use client";

import Link from "next/link";
import { AlertCircle, ArrowRight, RotateCcw } from "lucide-react";
import type { PivotRecommendation, SchemeEvaluation } from "@/lib/engine";
import { t, type Lang } from "@/lib/i18n";
import type {
  FactKey,
  FactProvenanceMap,
  UserProfileFacts,
} from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  canProceedToReview,
  type CopilotStarterChip,
} from "./copilot-state";
import { FactsPanel } from "./FactsPanel";
import { PivotsPanel } from "./PivotsPanel";
import { StarterQuickChips } from "./QuickChips";
import { SchemeList } from "./SchemeList";

interface ResultsPaneProps {
  lang: Lang;
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  schemes: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  schemesLoading: boolean;
  schemesError: string | null;
  pivots: readonly PivotRecommendation[];
  starterChips: readonly CopilotStarterChip[];
  readyForReview: boolean;
  busy: boolean;
  onEditFact: (fact: FactKey, value: unknown) => Promise<void>;
  onRemoveFact: (fact: FactKey) => Promise<void>;
  onStarterSelect: (message: string) => Promise<void>;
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
  starterChips,
  readyForReview,
  busy,
  onEditFact,
  onRemoveFact,
  onStarterSelect,
  onReloadSchemes,
}: ResultsPaneProps) {
  const hasFacts = Object.values(facts).some((v) => v !== undefined && v !== null);
  const canReview = canProceedToReview(readyForReview, schemes);

  const handleJumpToScheme = (slug: string) => {
    const el = document.getElementById(`scheme-card-${slug}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  return (
    <section
      aria-label={t(lang, "schemes.heading")}
      className="flex h-full min-h-0 flex-col bg-[var(--color-bg-surface-muted)]/40"
    >
      {/* Independently scrollable results body */}
      <div
        tabIndex={0}
        className="flex-1 min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 focus:outline-none sm:px-6"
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
              className="schemio-btn inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-text-error)]/40 bg-[var(--color-bg-surface)] px-3 text-[0.75rem] font-semibold"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t(lang, "chat.retry")}</span>
            </button>
          </div>
        )}

        {!hasFacts && schemes.length === 0 ? (
          <div className="space-y-4 rounded-2xl border border-dashed border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5">
            <p className="max-w-[46ch] text-[0.9375rem] leading-[1.55] text-[var(--color-text-secondary)]">
              {t(lang, "chat.emptyHint")}
            </p>
            <StarterQuickChips
              lang={lang}
              chips={starterChips}
              disabled={busy}
              onSelect={(chip) => void onStarterSelect(chip.message)}
            />
          </div>
        ) : (
          <>
            <PivotsPanel
              lang={lang}
              pivots={pivots}
              catalog={catalog}
              onJumpToScheme={handleJumpToScheme}
            />
            <SchemeList
              lang={lang}
              schemes={schemes}
              catalog={catalog}
              loading={schemesLoading}
            />
          </>
        )}
      </div>

      {/* Sticky footer CTA */}
      <footer className="shrink-0 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <div className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          {!canReview && (
            <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
              {t(lang, "review.ctaHint")}
            </p>
          )}
          {canReview ? (
            <Link
              href="/copilot/review"
              className="schemio-btn ms-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline hover:opacity-95"
            >
              <span>{t(lang, "review.cta")}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="ms-auto inline-flex min-h-11 cursor-not-allowed items-center justify-center gap-2 rounded-full bg-[var(--color-bg-surface-muted)] px-5 text-[0.875rem] font-semibold text-[var(--color-text-secondary)] opacity-70"
            >
              <span>{t(lang, "review.cta")}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}
