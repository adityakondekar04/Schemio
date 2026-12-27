"use client";

import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Wrench,
  XCircle,
} from "lucide-react";
import type { PredicateResult, SchemeEvaluation } from "@/lib/engine";
import { getFactLabel, t, type Lang } from "@/lib/i18n";
import {
  getLocalizedSchemeName,
  mapApplicationMode,
} from "@/lib/schemes/client";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import { sortSchemesByVerdict } from "./copilot-state";

export type SchemeFilter = "all" | SchemeEvaluation["verdict"];

interface SchemeListProps {
  lang: Lang;
  schemes: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  loading: boolean;
  filter: SchemeFilter;
  highlightedSlug?: string | null;
}

function CitationRow({
  lang,
  item,
  tone,
}: {
  lang: Lang;
  item: PredicateResult;
  tone: "pass" | "fail" | "fix";
}) {
  const { citation, fixHint } = item.predicate;
  return (
    <li className="py-2 text-[0.75rem]">
      <div className="flex items-start gap-2">
        {tone === "pass" ? (
          <CheckCircle2
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-badge-eligible-text)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        ) : tone === "fix" ? (
          <Wrench
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-badge-warn-text)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        ) : (
          <XCircle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-text-error)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="leading-[1.45] text-[var(--color-text-heading)]">
            <span className="font-mono text-[0.6875rem] font-semibold">
              {citation.clauseId}
            </span>
            <span className="text-[var(--color-text-placeholder)]"> — </span>
            <span className="text-[var(--color-text-secondary)]">
              {citation.summary}
            </span>
          </p>
          {fixHint && tone === "fix" && (
            <p className="text-[var(--color-text-placeholder)]">{fixHint}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-[var(--color-text-placeholder)]">
            <span>{citation.sourceTitle}</span>
            <span>·</span>
            <span className="tabular-nums">{citation.verifiedDate}</span>
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-[var(--color-text-secondary)] underline decoration-current/30 underline-offset-2 hover:text-[var(--color-text-heading)] hover:decoration-current"
            >
              <span>{t(lang, "scheme.officialSource")}</span>
              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * Flat, hairline-divided editorial scheme list.
 * Replaces noisy 4-sided nested card soup with pure typography,
 * a single quiet status dot, and smooth hover tinting.
 */
export function SchemeList({
  lang,
  schemes,
  catalog,
  loading,
  filter,
  highlightedSlug,
}: SchemeListProps) {
  const catalogMap = new Map(catalog.map((s) => [s.slug, s]));
  const sorted = sortSchemesByVerdict(schemes);
  const visible =
    filter === "all" ? sorted : sorted.filter((s) => s.verdict === filter);

  if (loading && schemes.length === 0) {
    return (
      <div className="space-y-3 pt-1" aria-label={t(lang, "scheme.loading")}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-lg bg-[var(--color-bg-surface-hover)]/60"
          />
        ))}
      </div>
    );
  }

  return (
    <ul className="-mx-2 divide-y divide-[var(--color-border-hairline)]">
      {visible.map((ev) => {
        const doc = catalogMap.get(ev.slug);
        if (!doc) return null;

        const title = getLocalizedSchemeName(doc, lang);
        const modeLabel = mapApplicationMode(doc.applicationMode);
        const translatedMode =
          modeLabel === "Online"
            ? t(lang, "mode.online")
            : modeLabel === "Hybrid"
              ? t(lang, "mode.hybrid")
              : t(lang, "mode.inPerson");

        const levelLabel =
          doc.level === "central"
            ? t(lang, "scheme.levelCentral")
            : doc.state ?? t(lang, "scheme.levelState");

        const missingFacts = Array.from(
          new Set(ev.unknown.map((u) => getFactLabel(lang, u.predicate.fact)))
        );

        const totalClauses =
          ev.passed.length +
          ev.failed.hardExclusions.length +
          ev.failed.fixableGaps.length;

        const isHighlighted = highlightedSlug === ev.slug;

        const dotClass =
          ev.verdict === "ELIGIBLE"
            ? "bg-[var(--color-badge-eligible-text)]"
            : ev.verdict === "INSUFFICIENT_INFO"
              ? "bg-[var(--color-badge-warn-text)]"
              : "bg-[var(--color-text-placeholder)] opacity-55";

        const statusTextClass =
          ev.verdict === "ELIGIBLE"
            ? "text-[var(--color-badge-eligible-text)]"
            : ev.verdict === "INSUFFICIENT_INFO"
              ? "text-[var(--color-badge-warn-text)]"
              : "text-[var(--color-text-placeholder)]";

        return (
          <li
            key={ev.slug}
            id={`scheme-card-${ev.slug}`}
            tabIndex={-1}
            className={`scroll-mt-4 rounded-xl px-2.5 py-3 transition-colors focus:outline-none ${
              isHighlighted
                ? "bg-[var(--color-bg-elevated)] ring-1 ring-[var(--color-accent-solid)]/35"
                : "hover:bg-[var(--color-bg-elevated)]/55"
            }`}
          >
            {/* Top meta row: single quiet dot + label + meta + external link */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-[0.6875rem]">
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 font-medium ${statusTextClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
                  />
                  <span>
                    {ev.verdict === "ELIGIBLE"
                      ? t(lang, "verdict.eligible")
                      : ev.verdict === "INSUFFICIENT_INFO"
                        ? t(lang, "verdict.needsInfo")
                        : t(lang, "verdict.ineligible")}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-[var(--color-text-placeholder)] opacity-50"
                >
                  ·
                </span>
                <span className="truncate text-[var(--color-text-placeholder)]">
                  {levelLabel} · {translatedMode}
                </span>
              </div>

              <a
                href={doc.officialPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${title} — ${t(lang, "scheme.officialPortal")}`}
                title={t(lang, "scheme.officialPortal")}
                className="schemio-btn grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--color-text-placeholder)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
              >
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>

            <h3 className="mt-1 text-[0.875rem] font-medium leading-[1.35] text-[var(--color-text-heading)]">
              {title}
            </h3>
            <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-[1.45] text-[var(--color-text-secondary)] opacity-85">
              {doc.benefitSummary}
            </p>

            {ev.verdict === "INSUFFICIENT_INFO" && missingFacts.length > 0 && (
              <p className="mt-1.5 text-[0.75rem] leading-[1.4] text-[var(--color-text-placeholder)]">
                {t(lang, "scheme.missingPrefix", {
                  items: missingFacts.join(", "),
                })}
              </p>
            )}

            {totalClauses > 0 && (
              <details open={isHighlighted} className="group mt-2">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[0.75rem] font-medium text-[var(--color-text-placeholder)] transition-colors hover:text-[var(--color-text-secondary)] [&::-webkit-details-marker]:hidden">
                  <span className="tabular-nums">
                    {t(lang, "scheme.whyProof")} ({totalClauses})
                  </span>
                  <ChevronDown
                    className="h-3 w-3 shrink-0 transition-transform duration-150 group-open:rotate-180"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-1.5 border-s border-[var(--color-border-subtle)] ps-3">
                  {ev.failed.hardExclusions.length > 0 && (
                    <ul className="divide-y divide-[var(--color-border-hairline)]">
                      {ev.failed.hardExclusions.map((p) => (
                        <CitationRow
                          key={p.predicate.id}
                          lang={lang}
                          item={p}
                          tone="fail"
                        />
                      ))}
                    </ul>
                  )}

                  {ev.failed.fixableGaps.length > 0 && (
                    <ul className="divide-y divide-[var(--color-border-hairline)]">
                      {ev.failed.fixableGaps.map((p) => (
                        <CitationRow
                          key={p.predicate.id}
                          lang={lang}
                          item={p}
                          tone="fix"
                        />
                      ))}
                    </ul>
                  )}

                  {ev.passed.length > 0 && (
                    <ul className="divide-y divide-[var(--color-border-hairline)]">
                      {ev.passed.map((p) => (
                        <CitationRow
                          key={p.predicate.id}
                          lang={lang}
                          item={p}
                          tone="pass"
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
