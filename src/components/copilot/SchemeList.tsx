"use client";

import {
  CheckCircle2,
  ChevronDown,
  CircleHelp,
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
    <li className="space-y-1 rounded-lg bg-[var(--color-bg-base)] px-2.5 py-2 text-[0.75rem]">
      <div className="flex items-start gap-2">
        {tone === "pass" ? (
          <CheckCircle2
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-badge-eligible-text)]"
            aria-hidden="true"
          />
        ) : tone === "fix" ? (
          <Wrench
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-badge-warn-text)]"
            aria-hidden="true"
          />
        ) : (
          <XCircle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-text-error)]"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="leading-[1.4] text-[var(--color-text-heading)]">
            <span className="font-semibold">{citation.clauseId}</span>
            {" — "}
            {citation.summary}
          </p>
          {fixHint && tone === "fix" && (
            <p className="text-[var(--color-text-secondary)]">{fixHint}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-[var(--color-text-secondary)]">
            <span>{citation.sourceTitle}</span>
            <span>·</span>
            <span>{citation.verifiedDate}</span>
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-[var(--color-accent-solid)] underline decoration-current/40 underline-offset-2 hover:decoration-current"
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
      <div className="space-y-2.5" aria-label={t(lang, "scheme.loading")}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[96px] animate-pulse rounded-xl bg-[var(--color-bg-elevated)]"
          />
        ))}
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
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

        return (
          <li
            key={ev.slug}
            id={`scheme-card-${ev.slug}`}
            tabIndex={-1}
            className={`scroll-mt-4 rounded-xl border bg-[var(--color-bg-elevated)] p-3.5 transition-all focus:outline-none ${
              isHighlighted
                ? "border-[var(--color-accent-solid)] ring-2 ring-[var(--color-accent-solid)]/25"
                : "border-[var(--color-border-subtle)] hover:border-[var(--color-border-default)]"
            }`}
          >
            {/* Top meta row: single verdict badge + quiet text metadata + external portal link */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${
                    ev.verdict === "ELIGIBLE"
                      ? "bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                      : ev.verdict === "INSUFFICIENT_INFO"
                        ? "bg-[var(--color-badge-warn-bg)] text-[var(--color-badge-warn-text)]"
                        : "bg-[var(--color-badge-muted-bg)] text-[var(--color-badge-muted-text)]"
                  }`}
                >
                  {ev.verdict === "ELIGIBLE" ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : ev.verdict === "INSUFFICIENT_INFO" ? (
                    <CircleHelp className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {ev.verdict === "ELIGIBLE"
                      ? t(lang, "verdict.eligible")
                      : ev.verdict === "INSUFFICIENT_INFO"
                        ? t(lang, "verdict.needsInfo")
                        : t(lang, "verdict.ineligible")}
                  </span>
                </span>
                <span className="truncate text-[0.6875rem] text-[var(--color-text-secondary)]">
                  {levelLabel} · {translatedMode}
                </span>
              </div>

              <a
                href={doc.officialPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${title} — ${t(lang, "scheme.officialPortal")}`}
                title={t(lang, "scheme.officialPortal")}
                className="schemio-btn grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>

            <h3 className="mt-2 text-[0.875rem] font-semibold leading-[1.35] text-[var(--color-text-heading)]">
              {title}
            </h3>
            <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-[1.45] text-[var(--color-text-secondary)]">
              {doc.benefitSummary}
            </p>

            {ev.verdict === "INSUFFICIENT_INFO" && missingFacts.length > 0 && (
              <p className="mt-2 text-[0.75rem] text-[var(--color-badge-warn-text)]">
                {t(lang, "scheme.missingPrefix", {
                  items: missingFacts.join(", "),
                })}
              </p>
            )}

            {totalClauses > 0 && (
              <details
                open={isHighlighted}
                className="group mt-2.5 border-t border-[var(--color-border-hairline)] pt-2"
              >
                <summary className="flex min-h-7 cursor-pointer list-none items-center justify-between text-[0.75rem] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]">
                  <span className="tabular-nums">
                    {t(lang, "scheme.whyProof")} ({totalClauses})
                  </span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-2 space-y-2.5">
                  {ev.failed.hardExclusions.length > 0 && (
                    <ul className="space-y-1.5">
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
                    <ul className="space-y-1.5">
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
                    <ul className="space-y-1.5">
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
