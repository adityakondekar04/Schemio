"use client";

import Image from "next/image";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CircleHelp,
  Clock,
  ExternalLink,
  Globe,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
  XCircle,
} from "lucide-react";
import { SchemioLogo } from "@/components/SchemioLogo";
import type { ActionPlan, SchemeEvaluation } from "@/lib/engine";
import { t, type Lang } from "@/lib/i18n";
import { getLocalizedSchemeName } from "@/lib/schemes/client";
import { getSchemeMedia, getSchemeMediaAlt } from "@/lib/schemes/media";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import type { SchemeGuide } from "@/lib/types/guides";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import { YouTubeGuideCard } from "./YouTubeGuideCard";

interface SchemeDetailViewProps {
  scheme: SchemeRuleDocument;
  guide: SchemeGuide;
  evaluation: SchemeEvaluation;
  actionPlan: ActionPlan;
  initialLang: Lang;
  isAuthenticated: boolean;
}

const LANG_OPTIONS: { code: Lang; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिं" },
  { code: "mr", label: "मरा" },
];

export function SchemeDetailView({
  scheme,
  guide,
  evaluation,
  actionPlan,
  initialLang,
  isAuthenticated,
}: SchemeDetailViewProps) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const activeTransitionRef = React.useRef<{ finished: Promise<void> } | null>(
    null
  );

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("schemio-lang");
      if (stored === "en" || stored === "hi" || stored === "mr") {
        setLang(stored);
      }
    } catch {
      // Ignore blocked storage
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const handleLanguageChange = (nextLang: Lang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem("schemio-lang", nextLang);
      document.documentElement.lang = nextLang;
    } catch {
      // Ignore storage errors
    }
    if (isAuthenticated) {
      void fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLang }),
      }).catch(() => {});
    }
  };

  const handleToggleTheme = () => {
    toggleThemeWithTransition(
      isDarkRendered,
      systemDark,
      activeTransitionRef,
      (nextPref, target) => {
        setThemePref(nextPref);
        setAnnouncement(
          target === "dark" ? "Switched to night mode" : "Switched to day mode"
        );
      }
    );
  };

  const mediaOpts = {
    coverImageUrl: scheme.metadata?.coverImageUrl,
    tags: scheme.tags,
  };
  const media = getSchemeMedia(scheme.slug, mediaOpts);
  const mediaAlt = getSchemeMediaAlt(scheme.slug, lang, mediaOpts);
  const isUnoptimizedArt =
    media.imageUrl.endsWith(".svg") || media.imageUrl.startsWith("data:");
  const displayName = getLocalizedSchemeName(scheme, lang);
  const overview = guide.overview[lang] || guide.overview.en;

  const allRules = [
    ...evaluation.passed.map((r) => ({ ...r, bucket: "pass" as const })),
    ...evaluation.unknown.map((r) => ({ ...r, bucket: "unknown" as const })),
    ...evaluation.failed.fixableGaps.map((r) => ({
      ...r,
      bucket: "fixable" as const,
    })),
    ...evaluation.failed.hardExclusions.map((r) => ({
      ...r,
      bucket: "fail" as const,
    })),
  ];

  const modeText =
    scheme.applicationMode === "online_only"
      ? t(lang, "mode.online")
      : scheme.applicationMode === "hybrid"
        ? t(lang, "mode.hybrid")
        : t(lang, "mode.inPerson");

  const deadlineText = scheme.deadline
    ? scheme.deadline.type === "rolling"
      ? t(lang, "scheme.deadlineRolling")
      : scheme.deadline.date ?? scheme.deadline.label
    : t(lang, "scheme.deadlineRolling");

  let regularStepIdx = 0;

  return (
    <div className="min-h-[100dvh] bg-[var(--color-bg-dash-canvas)] text-[var(--color-text-primary)]">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard"
              className="schemio-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, "detail.backToDashboard")}</span>
            </Link>
            <Link
              href="/"
              className="hidden items-center gap-2 text-[var(--color-text-heading)] no-underline sm:inline-flex"
            >
              <SchemioLogo className="h-[22px] w-[22px] shrink-0" />
              <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">
                Schemio
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-2">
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
                    onClick={() => handleLanguageChange(opt.code)}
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
              onClick={handleToggleTheme}
              aria-label={
                isDarkRendered ? "Switch to day mode" : "Switch to night mode"
              }
              className="schemio-btn grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              {isDarkRendered ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8"
      >
        {/* Editorial Hero Card with Unsplash Cover */}
        <section className="overflow-hidden rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] shadow-[var(--shadow-dash-surface)]">
          <div
            className={`relative aspect-[21/9] min-h-[180px] w-full bg-gradient-to-br ${media.fallbackGradient}`}
          >
            <Image
              src={media.imageUrl}
              alt={mediaAlt}
              fill
              unoptimized={isUnoptimizedArt}
              priority
              fetchPriority="high"
              sizes="(max-width: 1024px) 100vw, 1024px"
              className="object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
            />

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/90 px-3 py-0.5 text-[0.75rem] font-semibold text-[#1b2214]">
                  {scheme.level === "central"
                    ? t(lang, "scheme.levelCentral")
                    : scheme.state ?? t(lang, "scheme.levelState")}
                </span>

                {evaluation.verdict === "ELIGIBLE" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#38432b] px-3 py-0.5 text-[0.75rem] font-semibold text-[#f7f6ec]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "verdict.eligible")}</span>
                  </span>
                ) : evaluation.verdict === "INSUFFICIENT_INFO" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#805208] px-3 py-0.5 text-[0.75rem] font-semibold text-white">
                    <CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "verdict.needsInfo")}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-3 py-0.5 text-[0.75rem] font-medium text-white">
                    <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "verdict.ineligible")}</span>
                  </span>
                )}
              </div>

              <h1 className="mt-2.5 max-w-[30ch] text-[1.5rem] font-semibold leading-[1.2] tracking-[-0.025em] text-white sm:text-[1.875rem]">
                {displayName}
              </h1>
              <p className="mt-1.5 max-w-[60ch] text-[0.9375rem] font-medium text-white/90">
                {scheme.benefitSummary}
              </p>
            </div>
          </div>
        </section>

        {/* Two-Column Body: Content Left + Sticky Action Rail Right */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="min-w-0 space-y-6">
            {/* 1. Scheme Overview */}
            <section
              aria-labelledby="detail-overview-h"
              className="rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <h2
                id="detail-overview-h"
                className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
              >
                {t(lang, "detail.overviewHeading")}
              </h2>
              <p className="mt-2.5 text-[0.9375rem] leading-[1.65] text-[var(--color-text-secondary)]">
                {overview}
              </p>
            </section>

            {/* 2. Eligibility Criteria (Deterministic Rule Breakdown) */}
            <section
              aria-labelledby="detail-elig-h"
              className="rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="detail-elig-h"
                  className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
                >
                  {t(lang, "detail.eligibilityHeading")}
                </h2>
                <span className="text-[0.8125rem] font-medium tabular-nums text-[var(--color-text-secondary)]">
                  {t(lang, "detail.eligibilityScore", {
                    passed: evaluation.passed.length,
                    total: allRules.length,
                  })}
                </span>
              </div>

              <ul className="mt-4 space-y-2.5">
                {allRules.map((item) => (
                  <li
                    key={item.predicate.id}
                    className="flex items-start gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/60 p-3.5 text-[0.875rem]"
                  >
                    {item.bucket === "pass" ? (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-eligible-text)]"
                        aria-hidden="true"
                      />
                    ) : item.bucket === "unknown" ? (
                      <CircleHelp
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-warn-text)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-error)]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-[var(--color-text-heading)]">
                        {item.predicate.citation.summary}
                      </p>
                      {item.bucket === "fixable" && item.predicate.fixHint && (
                        <p className="text-[0.8125rem] font-medium text-[var(--color-badge-warn-text)]">
                          {item.predicate.fixHint}
                        </p>
                      )}
                      <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
                        {item.predicate.citation.clauseId} ·{" "}
                        {item.predicate.citation.sourceTitle} ·{" "}
                        {t(lang, "scheme.verifiedOn", {
                          date: item.predicate.citation.verifiedDate,
                        })}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {/* 3. Required Documents (Step-0 Ordered via DAG) */}
            <section
              aria-labelledby="detail-docs-h"
              className="rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <h2
                id="detail-docs-h"
                className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
              >
                {t(lang, "detail.documentsHeading")}
              </h2>

              <ol className="mt-4 space-y-2.5">
                {actionPlan.steps.map((step) => {
                  const num = step.isStepZero ? 0 : ++regularStepIdx;
                  return (
                    <li
                      key={step.docId}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-[0.875rem] ${
                        step.isStepZero && step.status === "pending"
                          ? "border-[var(--color-accent-solid)]/45 bg-[var(--color-badge-eligible-bg)]/45"
                          : "border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/55"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold tabular-nums ${
                            step.isStepZero
                              ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                              : "bg-[var(--color-bg-auth-pill)] text-[var(--color-text-heading)]"
                          }`}
                        >
                          {num}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--color-text-heading)]">
                              {step.name}
                            </span>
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
                          {step.estimatedDays > 0 && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[0.75rem] tabular-nums text-[var(--color-text-secondary)]">
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>
                                {t(lang, "plan.daysEstimate", {
                                  days: step.estimatedDays,
                                })}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                          {step.mode === "online_only"
                            ? t(lang, "mode.online")
                            : step.mode === "hybrid"
                              ? t(lang, "mode.hybrid")
                              : t(lang, "mode.inPerson")}
                        </span>
                        <a
                          href={step.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${step.name} portal`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--color-accent-solid)] hover:bg-[var(--color-bg-surface-hover)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* 4. Step-by-Step How to Apply */}
            <section
              aria-labelledby="detail-steps-h"
              className="rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <h2
                id="detail-steps-h"
                className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
              >
                {t(lang, "detail.stepsHeading")}
              </h2>

              <ol className="mt-4 space-y-4">
                {guide.applicationSteps.map((step, index) => (
                  <li key={index} className="flex items-start gap-3.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-solid)] text-[0.8125rem] font-bold tabular-nums text-[var(--color-text-on-accent)]">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[0.9375rem] font-semibold text-[var(--color-text-heading)]">
                          {step.title[lang] || step.title.en}
                        </h3>
                        <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                          {step.mode === "online"
                            ? t(lang, "mode.online")
                            : step.mode === "hybrid"
                              ? t(lang, "mode.hybrid")
                              : t(lang, "mode.inPerson")}
                        </span>
                      </div>
                      <p className="text-[0.875rem] leading-[1.55] text-[var(--color-text-secondary)]">
                        {step.description[lang] || step.description.en}
                      </p>
                      {step.portalUrl && (
                        <a
                          href={step.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 pt-0.5 text-[0.8125rem] font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                        >
                          <span>{t(lang, "scheme.officialPortal")}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* 5. YouTube Video Walkthrough */}
            <section aria-labelledby="detail-video-h" className="space-y-3">
              <h2
                id="detail-video-h"
                className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
              >
                {t(lang, "detail.videoHeading")}
              </h2>
              <YouTubeGuideCard
                youtube={guide.youtube}
                coverImageUrl={media.imageUrl}
                coverAlt={mediaAlt}
                lang={lang}
              />
            </section>
          </div>

          {/* Right Sticky Quick-Facts & Action Rail */}
          <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
            <div className="space-y-4 rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-5 shadow-[var(--shadow-dash-surface)]">
              <dl className="space-y-3.5 text-[0.8125rem]">
                <div>
                  <dt className="text-[var(--color-text-secondary)]">
                    {t(lang, "detail.department")}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[var(--color-text-heading)]">
                    {scheme.department}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)]/70 pt-3">
                  <dt className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "detail.applicationMode")}</span>
                  </dt>
                  <dd className="font-semibold text-[var(--color-text-heading)]">
                    {modeText}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)]/70 pt-3">
                  <dt className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "detail.deadline")}</span>
                  </dt>
                  <dd className="font-semibold text-[var(--color-text-heading)]">
                    {deadlineText}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)]/70 pt-3">
                  <dt className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t(lang, "scheme.verifiedOn", { date: scheme.lastVerifiedDate })}</span>
                  </dt>
                  <dd className="tabular-nums text-[var(--color-text-secondary)]">
                    v{scheme.version}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2.5 pt-2">
                <a
                  href={scheme.officialPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="schemio-btn schemio-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-4 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
                >
                  <span>{t(lang, "detail.applyOfficial")}</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>

                <Link
                  href="/copilot"
                  className="schemio-btn flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-4 text-[0.875rem] font-semibold text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
                >
                  <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t(lang, "detail.checkInCopilot")}</span>
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
