"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileCode2,
  Loader2,
  MessageSquare,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  XCircle,
} from "lucide-react";
import type { EvaluateReport, PersonaResult } from "@/lib/evaluate/runner";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { SchemioLogo } from "./SchemioLogo";

interface EvaluateApiPayload extends EvaluateReport {
  source: "database" | "corpus";
}

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatFactValue(val: unknown): string {
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "number") return val.toLocaleString("en-IN");
  if (val === undefined || val === null) return "—";
  return String(val);
}

function verdictPillClass(verdict: string): string {
  if (verdict === "ELIGIBLE") {
    return "border-[var(--color-badge-eligible-bg)] bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]";
  }
  if (verdict === "INSUFFICIENT_INFO") {
    return "border-[var(--color-badge-warn-bg)] bg-[var(--color-badge-warn-bg)] text-[var(--color-badge-warn-text)]";
  }
  return "border-[var(--color-badge-muted-bg)] bg-[var(--color-badge-muted-bg)] text-[var(--color-badge-muted-text)]";
}

function verdictLabel(verdict: string): string {
  if (verdict === "ELIGIBLE") return "Eligible";
  if (verdict === "INSUFFICIENT_INFO") return "Needs info";
  if (verdict === "INELIGIBLE") return "Ineligible";
  return verdict;
}

function PersonaAccordionItem({
  persona,
  defaultOpen,
}: {
  persona: PersonaResult;
  defaultOpen: boolean;
}) {
  const passedCount = persona.assertions.filter((a) => a.pass).length;
  const totalCount = persona.assertions.length;
  const failedAssertions = persona.assertions.filter((a) => !a.pass);
  const verdictRows = Object.entries(persona.expected).map(([slug, expected]) => {
    const actualEv = persona.evaluations.find((e) => e.slug === slug);
    const actual = actualEv?.verdict ?? "MISSING";
    return {
      slug,
      expected,
      actual,
      pass: actual === expected,
    };
  });

  return (
    <details
      open={defaultOpen}
      className="group border-b border-[var(--color-border-hairline)] last:border-b-0"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--color-bg-surface-hover)] [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 items-center gap-3">
          {persona.passed ? (
            <CheckCircle2
              className="h-4.5 w-4.5 shrink-0 text-[var(--color-badge-eligible-text)]"
              strokeWidth={1.85}
              aria-hidden="true"
            />
          ) : (
            <XCircle
              className="h-4.5 w-4.5 shrink-0 text-[var(--color-text-error)]"
              strokeWidth={1.85}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[0.9375rem] font-semibold text-[var(--color-text-heading)]">
                {persona.name}
              </span>
              <span className="inline-flex items-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-1.5 py-0.5 text-[0.6875rem] font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">
                {persona.language}
              </span>
              {persona.caregiverMode && (
                <span className="inline-flex items-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                  Caregiver
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[0.8125rem] text-[var(--color-text-secondary)]">
              {persona.description}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <div className="hidden items-center gap-3 text-[0.75rem] tabular-nums text-[var(--color-text-secondary)] sm:flex">
            <span>
              {persona.questionsAsked}/{persona.maxQuestions} q
            </span>
            <span>{persona.citationCoverage.pct}% cited</span>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[0.75rem] font-semibold tabular-nums ${
              persona.passed
                ? "bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                : "bg-[var(--color-text-error)]/10 text-[var(--color-text-error)]"
            }`}
          >
            {passedCount}/{totalCount}
          </span>
          <ChevronDown
            className="h-4 w-4 text-[var(--color-text-secondary)] transition-transform duration-150 group-open:rotate-180"
            aria-hidden="true"
          />
        </div>
      </summary>

      <div className="space-y-6 border-t border-[var(--color-border-hairline)] bg-[var(--color-bg-dash-canvas)]/45 px-5 py-5">
        {/* Failure-first block inside persona */}
        {failedAssertions.length > 0 && (
          <div className="rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/8 p-4">
            <h4 className="text-[0.75rem] font-semibold uppercase tracking-wide text-[var(--color-text-error)]">
              Failed assertions ({failedAssertions.length})
            </h4>
            <ul className="mt-2 space-y-1.5 text-[0.8125rem]">
              {failedAssertions.map((a) => (
                <li key={a.id} className="text-[var(--color-text-heading)]">
                  <span className="font-medium">{a.label}</span>
                  <span className="ms-2 font-mono text-[0.75rem] text-[var(--color-text-error)]">
                    expected {JSON.stringify(a.expected)}, got{" "}
                    {JSON.stringify(a.actual)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Opening message */}
        <div>
          <h4 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
            Opening message
          </h4>
          <p className="mt-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3.5 py-2.5 text-[0.875rem] leading-relaxed text-[var(--color-text-heading)]">
            “{persona.openingMessage}”
          </p>
        </div>

        {/* Two-column layout: Verdicts + Facts */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h4 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
              Expected vs actual verdicts
            </h4>
            <div className="mt-2 overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
              <table className="w-full text-left text-[0.8125rem]">
                <thead className="border-b border-[var(--color-border-hairline)] bg-[var(--color-bg-dash-canvas)]/60 text-[0.6875rem] font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="px-3.5 py-2">Scheme</th>
                    <th className="px-3.5 py-2">Expected</th>
                    <th className="px-3.5 py-2">Actual</th>
                    <th className="px-3.5 py-2 text-right">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-hairline)]">
                  {verdictRows.map((row) => (
                    <tr key={row.slug}>
                      <td className="px-3.5 py-2.5 font-mono text-[0.75rem] text-[var(--color-text-heading)]">
                        {row.slug}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium ${verdictPillClass(row.expected)}`}
                        >
                          {verdictLabel(row.expected)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium ${verdictPillClass(row.actual)}`}
                        >
                          {verdictLabel(row.actual)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {row.pass ? (
                          <span className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-[var(--color-badge-eligible-text)]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-[var(--color-text-error)]">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Fail
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5">
            <h4 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
              Oracle facts ({Object.keys(persona.facts).length})
            </h4>
            <div className="mt-2 overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
              <dl className="divide-y divide-[var(--color-border-hairline)] text-[0.75rem]">
                {Object.entries(persona.facts).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-3 px-3.5 py-2"
                  >
                    <dt className="truncate font-mono text-[var(--color-text-secondary)]">
                      {k}
                    </dt>
                    <dd className="shrink-0 font-medium tabular-nums text-[var(--color-text-heading)]">
                      {formatFactValue(v)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        {/* Question simulation trace */}
        <div>
          <div className="flex items-center justify-between">
            <h4 className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Adaptive question simulation ({persona.questionsAsked} asked, max{" "}
              {persona.maxQuestions})
            </h4>
          </div>
          {persona.simulationTrace.length === 0 ? (
            <p className="mt-2 text-[0.8125rem] text-[var(--color-text-secondary)]">
              Zero follow-up questions needed — opening message resolved all
              evaluated rules.
            </p>
          ) : (
            <ol className="mt-2 divide-y divide-[var(--color-border-hairline)] overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
              {persona.simulationTrace.map((step) => (
                <li
                  key={`${step.step}-${step.fact}`}
                  className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5 text-[0.8125rem]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-[0.6875rem] text-[var(--color-text-secondary)]">
                      Q{step.step} · {step.fact} (score {step.score})
                    </span>
                    <p className="mt-0.5 text-[var(--color-text-heading)]">
                      {step.prompt}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-2 py-0.5 font-mono text-[0.75rem] text-[var(--color-text-heading)]">
                    {step.answered
                      ? `oracle: ${formatFactValue(step.oracleValue)}`
                      : "not in oracle (stopped)"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Action plans (Step-0 highlighted) */}
        {persona.plans.length > 0 && (
          <div>
            <h4 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
              Generated action plans ({persona.plans.length})
            </h4>
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {persona.plans.map((plan) => (
                <div
                  key={plan.slug}
                  className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[0.75rem] font-semibold text-[var(--color-text-heading)]">
                      {plan.slug}
                    </span>
                    <div className="flex items-center gap-1.5 text-[0.6875rem] tabular-nums text-[var(--color-text-secondary)]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{plan.criticalPathDays}d critical path</span>
                      {plan.deadline?.atRisk && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-warn-bg)] px-2 py-0.5 font-semibold text-[var(--color-badge-warn-text)]">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Deadline at risk ({plan.deadline.daysLeft}d left)
                        </span>
                      )}
                    </div>
                  </div>
                  <ol className="mt-2.5 space-y-1.5 text-[0.8125rem]">
                    {plan.steps.map((step, idx) => (
                      <li
                        key={step.docId}
                        className="flex items-center justify-between gap-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="w-4 shrink-0 text-[0.6875rem] tabular-nums text-[var(--color-text-secondary)]">
                            {idx + 1}.
                          </span>
                          {step.isStepZero && (
                            <span className="shrink-0 rounded bg-[var(--color-badge-warn-bg)] px-1.5 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-[var(--color-badge-warn-text)]">
                              Step 0
                            </span>
                          )}
                          <span className="truncate text-[var(--color-text-heading)]">
                            {step.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[0.6875rem] tabular-nums text-[var(--color-text-secondary)]">
                          {step.estimatedDays}d
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Citations list */}
        <div>
          <h4 className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--color-text-secondary)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verified citations ({persona.citationCoverage.cited}/
            {persona.citationCoverage.total}
            {persona.citationCoverage.unverified > 0
              ? ` · ${persona.citationCoverage.unverified} unverified`
              : ""}
            )
          </h4>
          <div className="mt-2 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
            <ul className="divide-y divide-[var(--color-border-hairline)] text-[0.75rem]">
              {persona.citations.map((c, idx) => (
                <li
                  key={`${c.schemeSlug}-${c.predicateId}-${idx}`}
                  className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-[var(--color-text-heading)]">
                        {c.clauseId}
                      </span>
                      <span className="text-[var(--color-text-secondary)]">
                        · {c.schemeSlug}
                      </span>
                      {c.unverified && (
                        <span className="rounded bg-[var(--color-badge-warn-bg)] px-1.5 py-0.5 text-[0.625rem] font-semibold text-[var(--color-badge-warn-text)]">
                          Unverified
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[var(--color-text-secondary)]">
                      {c.summary}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[var(--color-text-secondary)]">
                    <span className="hidden tabular-nums sm:inline">
                      {c.verifiedDate}
                    </span>
                    {c.sourceUrl && (
                      <a
                        href={c.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open source for ${c.clauseId}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </details>
  );
}

export function EvaluateWorkspace() {
  const [report, setReport] = useState<EvaluateApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedFailures, setCopiedFailures] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    const stored = readStoredTheme();
    setThemePref(stored);
    applyColorSchemeMeta(stored);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const runSuite = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/evaluate", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error?.message || "Failed to run evaluation.");
      }
      setReport(body.data as EvaluateApiPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run evaluation.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runSuite();
  }, [runSuite]);

  const failures = useMemo(() => {
    if (!report) return [];
    return report.results.flatMap((r) =>
      r.assertions
        .filter((a) => !a.pass)
        .map((a) => ({ personaId: r.personaId, personaName: r.name, ...a }))
    );
  }, [report]);

  const handleCopyFailures = useCallback(async () => {
    const text = failures
      .map(
        (f) =>
          `[${f.personaId}] ${f.id}: ${f.label} | expected ${JSON.stringify(f.expected)}, got ${JSON.stringify(f.actual)}`
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFailures(true);
      setTimeout(() => setCopiedFailures(false), 2000);
    } catch {
      // Clipboard may be blocked in insecure contexts
    }
  }, [failures]);

  return (
    <div className="min-h-screen bg-[var(--color-bg-dash-canvas)] text-[var(--color-text-primary)]">
      {/* Top navigation bar */}
      <header className="sticky top-0 z-20 h-14 border-b border-[var(--color-border-hairline)] bg-[var(--color-bg-elevated)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="flex items-center gap-2 text-[var(--color-text-heading)] no-underline"
            >
              <SchemioLogo className="h-5 w-5" />
              <span className="text-[0.9375rem] font-semibold tracking-tight">
                Schemio
              </span>
            </Link>
            <span
              aria-hidden="true"
              className="h-4 w-px bg-[var(--color-border-subtle)]"
            />
            <span className="text-[0.875rem] font-medium text-[var(--color-text-secondary)]">
              Evaluation sandbox
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/copilot"
              className="hidden rounded-lg px-2.5 py-1.5 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] sm:inline-flex"
            >
              Co-Pilot
            </Link>
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-2.5 py-1.5 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] sm:inline-flex"
            >
              Dashboard
            </Link>
            <button
              type="button"
              onClick={() => {
                toggleThemeWithTransition(
                  isDarkRendered,
                  systemDark,
                  activeTransitionRef,
                  (nextPref) => setThemePref(nextPref)
                );
              }}
              aria-label={isDarkRendered ? "Switch to day mode" : "Switch to night mode"}
              className="schemio-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              {isDarkRendered ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {/* Page heading */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[1.75rem] font-semibold tracking-tight text-[var(--color-text-heading)]">
              Evaluation sandbox
            </h1>
            <p className="mt-1 text-[0.9375rem] text-[var(--color-text-secondary)]">
              Runs the same deterministic engine used by the app and WhatsApp
              matcher.
            </p>
            {report && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[0.75rem] text-[var(--color-text-secondary)]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 py-0.5 font-medium text-[var(--color-text-heading)]">
                  {report.source === "database" ? (
                    <Database className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <FileCode2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  {report.source === "database" ? "Live DB" : "JSON corpus"} ·{" "}
                  {report.schemeCount} schemes
                </span>
                <span>Reference date {report.generatedAt.slice(0, 10)}</span>
                <span>Ran {formatTimestamp(new Date().toISOString())}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void runSuite()}
            disabled={loading}
            aria-busy={loading}
            className="schemio-btn inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--color-border-strong)] bg-[var(--color-bg-elevated)] px-4 text-[0.875rem] font-medium text-[var(--color-text-heading)] shadow-[var(--shadow-dash-surface)] transition-colors hover:bg-[var(--color-bg-surface-hover)] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Run again</span>
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-4 py-3 text-[0.875rem] text-[var(--color-text-error)]"
          >
            {error}
          </div>
        )}

        {/* Summary KPI strip */}
        {report && (
          <section
            aria-label="Evaluation summary"
            className={`grid gap-px overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-border-hairline)] sm:grid-cols-2 ${
              report.unverifiedCitations > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4"
            }`}
          >
            <div className="bg-[var(--color-bg-elevated)] px-5 py-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                {report.passed === report.total ? (
                  <CheckCircle2
                    className="h-4 w-4 text-[var(--color-badge-eligible-text)]"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="h-4 w-4 text-[var(--color-text-error)]"
                    aria-hidden="true"
                  />
                )}
                <span>Personas passed</span>
              </div>
              <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--color-text-heading)]">
                <AnimatedCounter value={report.passed} />/{report.total}
              </p>
            </div>

            <div className="bg-[var(--color-bg-elevated)] px-5 py-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Assertions passed</span>
              </div>
              <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--color-text-heading)]">
                <AnimatedCounter value={report.assertionsPassed} />/{report.assertionsTotal}
              </p>
            </div>

            <div className="bg-[var(--color-bg-elevated)] px-5 py-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                <span>Avg questions</span>
              </div>
              <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--color-text-heading)]">
                <AnimatedCounter value={report.avgQuestions} decimals={1} />
              </p>
            </div>

            <div className="bg-[var(--color-bg-elevated)] px-5 py-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Citation coverage</span>
              </div>
              <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--color-text-heading)]">
                <AnimatedCounter value={report.citationCoveragePct} suffix="%" />
              </p>
            </div>

            {report.unverifiedCitations > 0 && (
              <div className="bg-[var(--color-bg-elevated)] px-5 py-4">
                <div className="flex items-center gap-2 text-[0.75rem] font-medium text-[var(--color-badge-warn-text)]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>Unverified citations</span>
                </div>
                <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--color-badge-warn-text)]">
                  {report.unverifiedCitations}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Failure-first panel */}
        {failures.length > 0 && (
          <section
            aria-label="Failing assertions"
            className="rounded-2xl border border-[var(--color-text-error)]/30 bg-[var(--color-bg-elevated)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 text-[0.9375rem] font-semibold text-[var(--color-text-error)]">
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>{failures.length} failing assertions</span>
              </h2>
              <button
                type="button"
                onClick={() => void handleCopyFailures()}
                className="schemio-btn inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-dash-canvas)] px-3 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
              >
                {copiedFailures ? (
                  <Check className="h-3.5 w-3.5 text-[var(--color-badge-eligible-text)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedFailures ? "Copied" : "Copy failing assertions"}
                </span>
              </button>
            </div>
            <ul className="mt-3 divide-y divide-[var(--color-border-hairline)] text-[0.8125rem]">
              {failures.map((f, idx) => (
                <li
                  key={`${f.personaId}-${f.id}-${idx}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                >
                  <div>
                    <span className="font-mono text-[0.75rem] text-[var(--color-text-secondary)]">
                      [{f.personaId}]
                    </span>{" "}
                    <span className="font-medium text-[var(--color-text-heading)]">
                      {f.label}
                    </span>
                  </div>
                  <span className="font-mono text-[0.75rem] text-[var(--color-text-error)]">
                    expected {JSON.stringify(f.expected)}, got{" "}
                    {JSON.stringify(f.actual)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Loading skeleton */}
        {loading && !report && (
          <div className="space-y-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-6">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-12 animate-pulse rounded-xl bg-[var(--color-bg-surface-hover)]"
              />
            ))}
          </div>
        )}

        {/* Persona accordion */}
        {report && (
          <section
            aria-label="Persona results"
            className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
          >
            {report.results.map((persona) => (
              <PersonaAccordionItem
                key={persona.personaId}
                persona={persona}
                defaultOpen={!persona.passed || report.results.length === 1}
              />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
