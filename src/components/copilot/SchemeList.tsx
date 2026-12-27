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
import { computeVerdictCounts, sortSchemesByVerdict } from "./copilot-state";

interface SchemeListProps {
  lang: Lang;
  schemes: readonly SchemeEvaluation[];
  catalog: readonly SchemeRuleDocument[];
  loading: boolean;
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
    <li className="space-y-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-2.5 text-[0.75rem]">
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
          <p className="font-medium text-[var(--color-text-heading)]">
            {citation.clauseId} — {citation.summary}
          </p>
          {fixHint && tone === "fix" && (
            <p className="text-[var(--color-text-primary)]">{fixHint}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.6875rem] text-[var(--color-text-secondary)]">
            <span>{citation.sourceTitle}</span>
            <span>
              {t(lang, "scheme.verifiedOn", { date: citation.verifiedDate })}
            </span>
            {citation.unverified && (
              <span className="font-medium text-[var(--color-badge-warn-text)]">
                {t(lang, "scheme.unverifiedNote")}
              </span>
            )}
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-[var(--color-accent-solid)] underline underline-offset-2"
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
}: SchemeListProps) {
  const catalogMap = new Map(catalog.map((s) => [s.slug, s]));
  const sorted = sortSchemesByVerdict(schemes);
  const counts = computeVerdictCounts(schemes);

  return (
    <section aria-labelledby="schemes-panel-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="schemes-panel-heading"
          className="text-[0.875rem] font-semibold tracking-[-0.01em] text-[var(--color-text-heading)]"
        >
          {t(lang, "schemes.heading")}
        </h2>
        {schemes.length > 0 && (
          <p
            role="status"
            aria-live="polite"
            className="tabular-nums text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
          >
            {t(lang, "schemes.liveSummary", {
              eligible: counts.eligible,
              needsInfo: counts.needsInfo,
              ineligible: counts.ineligible,
            })}
          </p>
        )}
      </div>

      {loading && schemes.length === 0 ? (
        <div className="space-y-3" aria-label={t(lang, "scheme.loading")}>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[116px] animate-pulse rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)]"
            />
          ))}
        </div>
      ) : (
        <ul className="space-y-3">
          {sorted.map((ev) => {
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

            const missingFacts = Array.from(
              new Set(ev.unknown.map((u) => getFactLabel(lang, u.predicate.fact)))
            );

            const hasProofDetails =
              ev.passed.length > 0 ||
              ev.failed.hardExclusions.length > 0 ||
              ev.failed.fixableGaps.length > 0;

            return (
              <li
                key={ev.slug}
                id={`scheme-card-${ev.slug}`}
                tabIndex={-1}
                className="scroll-mt-4 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-4 transition-colors focus:border-[var(--color-accent-solid)] focus:outline-none"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.75rem] font-semibold ${
                          ev.verdict === "ELIGIBLE"
                            ? "bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                            : ev.verdict === "INSUFFICIENT_INFO"
                              ? "bg-[var(--color-badge-warn-bg)] text-[var(--color-badge-warn-text)]"
                              : "bg-[var(--color-badge-muted-bg)] text-[var(--color-badge-muted-text)]"
                        }`}
                      >
                        {ev.verdict === "ELIGIBLE" ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : ev.verdict === "INSUFFICIENT_INFO" ? (
                          <CircleHelp
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {ev.verdict === "ELIGIBLE"
                            ? t(lang, "verdict.eligible")
                            : ev.verdict === "INSUFFICIENT_INFO"
                              ? t(lang, "verdict.needsInfo")
                              : t(lang, "verdict.ineligible")}
                        </span>
                      </span>
                      <span className="rounded-full bg-[var(--color-bg-surface-muted)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                        {doc.level === "central"
                          ? t(lang, "scheme.levelCentral")
                          : doc.state ?? t(lang, "scheme.levelState")}
                      </span>
                      <span className="rounded-full bg-[var(--color-bg-surface-muted)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                        {translatedMode}
                      </span>
                      {doc.deadline && (
                        <span className="rounded-full bg-[var(--color-bg-surface-muted)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                          {doc.deadline.type === "rolling"
                            ? t(lang, "scheme.deadlineRolling")
                            : doc.deadline.date ?? doc.deadline.label}
                        </span>
                      )}
                    </div>

                    <h3 className="line-clamp-2 min-w-0 text-[0.9375rem] font-semibold leading-[1.35] text-[var(--color-text-heading)]">
                      {title}
                    </h3>
                    <p className="text-[0.8125rem] leading-[1.45] text-[var(--color-text-primary)]">
                      {doc.benefitSummary}
                    </p>
                  </div>

                  <a
                    href={doc.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="schemio-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--color-border-default)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
                  >
                    <span>{t(lang, "scheme.officialPortal")}</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>

                {ev.verdict === "INSUFFICIENT_INFO" && missingFacts.length > 0 && (
                  <p className="mt-2.5 rounded-lg bg-[var(--color-bg-surface-muted)] px-2.5 py-1.5 text-[0.75rem] text-[var(--color-text-secondary)]">
                    {t(lang, "scheme.missingPrefix", {
                      items: missingFacts.join(", "),
                    })}
                  </p>
                )}

                {hasProofDetails && (
                  <details className="group mt-3 border-t border-[var(--color-border-subtle)] pt-2.5">
                    <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between text-[0.75rem] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]">
                      <span>{t(lang, "scheme.whyProof")}</span>
                      <ChevronDown
                        className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    <div className="mt-2.5 space-y-3">
                      {ev.failed.hardExclusions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--color-text-error)]">
                            {t(lang, "scheme.failedRules")}
                          </p>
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
                        </div>
                      )}

                      {ev.failed.fixableGaps.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--color-badge-warn-text)]">
                            {t(lang, "scheme.fixableGaps")}
                          </p>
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
                        </div>
                      )}

                      {ev.passed.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--color-badge-eligible-text)]">
                            {t(lang, "scheme.passedRules")}
                          </p>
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
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
