"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  CircleHelp,
  Clock,
  ExternalLink,
  Globe,
  Printer,
  ShieldCheck,
} from "lucide-react";
import { SchemioLogo } from "@/components/SchemioLogo";
import { getFactLabel, t, type Lang } from "@/lib/i18n";
import type { VerifiedPlanPayload } from "@/lib/plan/types";
import {
  formatDateTime,
  formatShortDate,
  getLocalizedSchemeName,
  getPlanProgressStorageKey,
  makeStepCheckKey,
  partitionPlanSchemes,
} from "./plan-helpers";

interface PlanDocumentViewProps {
  token: string;
  payload: VerifiedPlanPayload;
  alertsEnabled: boolean;
}

const LANG_OPTIONS: { code: Lang; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिं" },
  { code: "mr", label: "मरा" },
];

export function PlanDocumentView({
  token,
  payload,
  alertsEnabled,
}: PlanDocumentViewProps) {
  const [lang, setLang] = useState<Lang>(payload.language);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const storageKey = useMemo(() => getPlanProgressStorageKey(token), [token]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") {
          setCheckedSteps(parsed);
        }
      }
    } catch {
      // Ignore blocked storage
    }
  }, [storageKey]);

  const toggleStep = (slug: string, docId: string) => {
    const key = makeStepCheckKey(slug, docId);
    setCheckedSteps((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore blocked storage
      }
      return next;
    });
  };

  const { eligible, insufficientInfo, latestVerifiedDate } = useMemo(
    () =>
      partitionPlanSchemes(
        payload.schemes,
        payload.verdictsTrace,
        payload.actionPlans
      ),
    [payload.actionPlans, payload.schemes, payload.verdictsTrace]
  );

  const versionEntries = useMemo(
    () => Object.entries(payload.auditLog.schemeVersions).sort(([a], [b]) => a.localeCompare(b)),
    [payload.auditLog.schemeVersions]
  );

  return (
    <div className="min-h-[100dvh] bg-[var(--color-bg-dash-canvas)] py-6 text-[var(--color-text-primary)] print:bg-white print:py-0">
      <div className="plan-print mx-auto max-w-3xl space-y-6 px-4 sm:px-6 print:max-w-none print:px-0">
        {/* Top Utility Bar (Hidden in Print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/copilot"
            className="schemio-btn inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t(lang, "review.backToCopilot")}</span>
          </Link>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={t(lang, "copilot.languageLabel")}
              className="inline-flex rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-0.5"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLang(opt.code)}
                    className={`min-h-8 cursor-pointer rounded-full px-2.5 text-[0.75rem] font-semibold transition-colors ${
                      active
                        ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="schemio-btn schemio-btn-primary inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)] px-4 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)]"
            >
              <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, "plan.printCta")}</span>
            </button>
          </div>
        </div>

        {/* Plan Header */}
        <header className="plan-section rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)] print:rounded-none print:border-0 print:border-b print:border-neutral-300 print:px-0 print:shadow-none">
          <div className="flex items-center gap-2.5 text-[var(--color-text-heading)]">
            <SchemioLogo className="h-[26px] w-[26px] shrink-0" />
            <span className="text-[1rem] font-semibold tracking-[-0.02em]">
              Schemio
            </span>
          </div>

          <h1 className="mt-4 text-[1.625rem] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--color-text-heading)]">
            {t(lang, "plan.heading")}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-[var(--color-text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {t(lang, "plan.approvedOn", {
                  date: formatDateTime(payload.auditLog.approvedAt),
                })}
              </span>
            </span>
            {latestVerifiedDate && (
              <span>
                {t(lang, "plan.rulesVerified", {
                  date: formatShortDate(latestVerifiedDate),
                })}
              </span>
            )}
          </div>
          <p className="no-print mt-2 text-[0.75rem] text-[var(--color-text-secondary)]">
            {t(lang, "plan.savedOnDevice")}
          </p>
        </header>

        {/* Eligible Schemes & Ordered Action Checklists */}
        {eligible.length === 0 ? (
          <section className="plan-section rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 text-[0.9375rem] text-[var(--color-text-secondary)] shadow-[var(--shadow-dash-surface)]">
            {t(lang, "plan.noEligibleYet")}
          </section>
        ) : (
          eligible.map(({ scheme, evaluation, plan }) => {
            const title = getLocalizedSchemeName(scheme, lang);
            const sectionHeadingId = `plan-scheme-${scheme.slug}`;
            const deadlineId = `plan-deadline-${scheme.slug}`;
            const topPassed = evaluation.passed.slice(0, 3);
            let regularStepNum = 0;

            return (
              <section
                key={scheme.slug}
                aria-labelledby={sectionHeadingId}
                className="plan-section space-y-5 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)] print:rounded-none print:border print:border-neutral-300 print:shadow-none"
              >
                {/* Scheme Heading */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-eligible-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-badge-eligible-text)]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t(lang, "verdict.eligible")}</span>
                    </span>
                    <span className="rounded-full border border-[var(--color-border-subtle)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                      {scheme.level === "central"
                        ? t(lang, "scheme.levelCentral")
                        : scheme.state ?? t(lang, "scheme.levelState")}
                    </span>
                  </div>
                  <h2
                    id={sectionHeadingId}
                    className="text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
                  >
                    {title}
                  </h2>
                  <p className="text-[0.875rem] font-medium text-[var(--color-accent-muted)]">
                    {scheme.benefitSummary}
                  </p>
                </div>

                {/* Trip Summary Banner */}
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/70 px-4 py-3 text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="h-4 w-4 shrink-0 text-[var(--color-accent-solid)]" aria-hidden="true" />
                    <span>
                      {t(lang, "plan.tripOnline", {
                        count: plan.tripSummary.online,
                      })}
                    </span>
                  </span>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 shrink-0 text-[var(--color-accent-solid)]" aria-hidden="true" />
                    <span>
                      {t(lang, "plan.tripVisits", {
                        count: plan.tripSummary.visits,
                      })}
                    </span>
                  </span>
                </div>

                {/* Deadline Callout (Static labelled region, no role="alert") */}
                {plan.deadline && plan.deadline.atRisk && (
                  <div
                    role="region"
                    aria-labelledby={deadlineId}
                    className="flex items-start gap-3 rounded-2xl border border-[var(--color-badge-warn-text)]/35 bg-[var(--color-badge-warn-bg)] px-4 py-3 text-[0.875rem] text-[var(--color-badge-warn-text)]"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p id={deadlineId} className="font-semibold">
                        {t(lang, "plan.deadlineAtRiskTitle")}
                      </p>
                      <p className="text-[0.8125rem]">
                        {t(lang, "plan.deadlineAtRiskBody", {
                          criticalDays: plan.criticalPathDays,
                          daysLeft: plan.deadline.daysLeft,
                          date: formatShortDate(plan.deadline.date),
                        })}
                      </p>
                    </div>
                  </div>
                )}

                {plan.deadline && !plan.deadline.atRisk && (
                  <p className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-[var(--color-text-secondary)]">
                    <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {t(lang, "plan.deadlineOk", {
                        date: formatShortDate(plan.deadline.date),
                        daysLeft: plan.deadline.daysLeft,
                      })}
                    </span>
                  </p>
                )}

                {/* Why You Qualify (Top 2–3 citations) */}
                {topPassed.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                      {t(lang, "plan.whyQualify")}
                    </h3>
                    <ul className="space-y-1.5 text-[0.8125rem]">
                      {topPassed.map((item) => (
                        <li
                          key={item.predicate.id}
                          className="flex items-start gap-2 text-[var(--color-text-primary)]"
                        >
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-eligible-text)]"
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-medium">
                              {item.predicate.citation.summary}
                            </span>{" "}
                            <span className="text-[0.75rem] text-[var(--color-text-secondary)]">
                              ({item.predicate.citation.clauseId} ·{" "}
                              {t(lang, "scheme.verifiedOn", {
                                date: item.predicate.citation.verifiedDate,
                              })}
                              )
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Ordered Document Checklist */}
                <div className="space-y-2.5">
                  <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                    {t(lang, "plan.checklistHeading")}
                  </h3>
                  <ol className="space-y-2.5">
                    {plan.steps.map((step) => {
                      const stepNumber = step.isStepZero
                        ? 0
                        : ++regularStepNum;
                      const checkKey = makeStepCheckKey(scheme.slug, step.docId);
                      const isDone =
                        step.status === "completed" ||
                        checkedSteps[checkKey] === true;
                      const isSubmit = step.docId === "submit_application";

                      return (
                        <li
                          key={step.docId}
                          className={`plan-step rounded-2xl border p-3.5 transition-colors ${
                            step.isStepZero && step.status === "pending"
                              ? "border-[var(--color-accent-solid)]/45 bg-[var(--color-badge-eligible-bg)]/45"
                              : "border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/45"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              id={`step-${checkKey}`}
                              checked={isDone}
                              disabled={step.status === "completed"}
                              onChange={() =>
                                toggleStep(scheme.slug, step.docId)
                              }
                              aria-label={`${step.name}`}
                              className="no-print mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-accent-solid)]"
                            />
                            <span
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold tabular-nums ${
                                step.isStepZero
                                  ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                                  : "bg-[var(--color-bg-auth-pill)] text-[var(--color-text-heading)]"
                              }`}
                            >
                              {stepNumber}
                            </span>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <label
                                  htmlFor={`step-${checkKey}`}
                                  className={`cursor-pointer text-[0.9375rem] font-semibold text-[var(--color-text-heading)] ${
                                    isDone ? "line-through opacity-75" : ""
                                  }`}
                                >
                                  {step.name}
                                </label>
                                {step.isStepZero && step.status === "pending" && (
                                  <span className="rounded-full bg-[var(--color-accent-solid)] px-2 py-0.5 text-[0.6875rem] font-semibold text-[var(--color-text-on-accent)]">
                                    {t(lang, "plan.stepZeroBadge")}
                                  </span>
                                )}
                                {step.status === "completed" && (
                                  <span className="rounded-full bg-[var(--color-badge-eligible-bg)] px-2 py-0.5 text-[0.6875rem] font-semibold text-[var(--color-badge-eligible-text)]">
                                    ✓ {t(lang, "plan.alreadyHave")}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem] text-[var(--color-text-secondary)]">
                                <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2 py-0.5 font-medium">
                                  {step.mode === "online_only"
                                    ? t(lang, "mode.online")
                                    : step.mode === "hybrid"
                                      ? t(lang, "mode.hybrid")
                                      : t(lang, "mode.inPerson")}
                                </span>
                                {step.estimatedDays > 0 && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    {t(lang, "plan.daysEstimate", {
                                      days: step.estimatedDays,
                                    })}
                                  </span>
                                )}
                                {step.startByDate && (
                                  <span className="font-medium tabular-nums text-[var(--color-text-heading)]">
                                    {t(lang, "plan.startBy", {
                                      date: formatShortDate(step.startByDate),
                                    })}
                                  </span>
                                )}
                                <a
                                  href={step.portalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                                >
                                  <span>
                                    {isSubmit
                                      ? t(lang, "scheme.officialPortal")
                                      : t(lang, "scheme.officialSource")}
                                  </span>
                                  <ExternalLink
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                </a>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </section>
            );
          })
        )}

        {/* Still To Verify Section */}
        {insufficientInfo.length > 0 && (
          <section
            aria-labelledby="still-to-verify-heading"
            className="plan-section space-y-3 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
          >
            <div className="flex items-center gap-2 text-[var(--color-badge-warn-text)]">
              <CircleHelp className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2
                id="still-to-verify-heading"
                className="text-[1.125rem] font-semibold text-[var(--color-text-heading)]"
              >
                {t(lang, "plan.stillToVerifyHeading")}
              </h2>
            </div>
            <p className="text-[0.875rem] text-[var(--color-text-secondary)]">
              {t(lang, "plan.stillToVerifySubtitle")}
            </p>
            <ul className="space-y-2.5">
              {insufficientInfo.map(({ scheme, evaluation }) => {
                const missingLabels = Array.from(
                  new Set(
                    evaluation.unknown.map((u) =>
                      getFactLabel(lang, u.predicate.fact)
                    )
                  )
                ).join(", ");

                return (
                  <li
                    key={scheme.slug}
                    className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/60 p-3.5 text-[0.875rem]"
                  >
                    <p className="font-semibold text-[var(--color-text-heading)]">
                      {getLocalizedSchemeName(scheme, lang)}
                    </p>
                    <p className="mt-0.5 text-[0.8125rem] text-[var(--color-text-secondary)]">
                      {t(lang, "scheme.missingPrefix", {
                        items: missingLabels || "—",
                      })}
                    </p>
                  </li>
                );
              })}
            </ul>
            <Link
              href="/copilot"
              className="no-print schemio-btn inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] px-4 text-[0.8125rem] font-semibold text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, "review.backToCopilot")}</span>
            </Link>
          </section>
        )}

        {/* Feature-flagged WhatsApp Alerts CTA (enabled in Shift 08) */}
        {alertsEnabled && (
          <section className="no-print flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-5 shadow-[var(--shadow-dash-surface)]">
            <div className="flex items-center gap-3">
              <Bell className="h-5 w-5 shrink-0 text-[var(--color-accent-solid)]" aria-hidden="true" />
              <span className="text-[0.9375rem] font-semibold text-[var(--color-text-heading)]">
                {t(lang, "plan.alertsCta")}
              </span>
            </div>
            <Link
              href={`/alerts?plan=${encodeURIComponent(token)}`}
              className="schemio-btn schemio-btn-primary inline-flex min-h-10 items-center rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
            >
              {t(lang, "plan.alertsCta")}
            </Link>
          </section>
        )}

        {/* Deterministic Audit Footer */}
        <footer className="plan-section space-y-2 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-5 text-[0.75rem] leading-[1.55] text-[var(--color-text-secondary)] shadow-[var(--shadow-dash-surface)] print:rounded-none print:border-0 print:border-t print:border-neutral-300 print:px-0 print:shadow-none">
          <p className="font-semibold text-[var(--color-text-heading)]">
            {t(lang, "plan.auditTitle")}
          </p>
          <p>
            {t(lang, "plan.approvedOn", {
              date: payload.auditLog.approvedAt,
            })}
          </p>
          {versionEntries.length > 0 && (
            <p className="tabular-nums">
              {versionEntries.map(([slug, ver]) => `${slug}@v${ver}`).join(" · ")}
            </p>
          )}
          <p className="pt-1 font-medium text-[var(--color-text-primary)]">
            {t(lang, "plan.auditDisclaimer")}
          </p>
        </footer>
      </div>
    </div>
  );
}
