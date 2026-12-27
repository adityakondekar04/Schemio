"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, ChevronRight } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { CopilotMessageTrace } from "./copilot-state";

interface TraceStepProps {
  lang: Lang;
  trace: CopilotMessageTrace;
}

/**
 * Quiet, editorial rule-check disclosure line above assistant prose.
 * Zero sparkle gimmicks — shows an honest status dot/check and expands
 * smoothly to reveal extracted facts and confirmation flags.
 */
export function TraceStep({ lang, trace }: TraceStepProps) {
  const [open, setOpen] = useState(false);
  const reduced = !!useReducedMotion();

  const summary = trace.extractionFailed
    ? t(lang, "trace.extractionFallback")
    : trace.factCount > 0
      ? t(lang, "trace.stepLabel", {
          facts: `${trace.factCount} ${trace.factCount === 1 ? "fact" : "facts"}`,
          eligible: trace.eligibleCount,
        })
      : t(lang, "trace.stepNoFacts", { total: trace.totalSchemes });

  const hasDetails =
    Boolean(trace.extractedSummary) ||
    Boolean(trace.needsConfirmation && trace.needsConfirmation.length > 0);

  if (!hasDetails) {
    return (
      <div className="mb-1 inline-flex items-center gap-1.5 text-[0.75rem] text-[var(--color-text-placeholder)]">
        {trace.extractionFailed ? (
          <AlertTriangle
            className="h-3 w-3 shrink-0 text-[var(--color-badge-warn-text)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        ) : (
          <Check
            className="h-3 w-3 shrink-0 text-[var(--color-badge-eligible-text)] opacity-80"
            strokeWidth={2}
            aria-hidden="true"
          />
        )}
        <span className="tabular-nums">{summary}</span>
      </div>
    );
  }

  return (
    <div className="mb-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="schemio-btn group -ms-1.5 inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[0.75rem] font-medium text-[var(--color-text-placeholder)] transition-colors hover:bg-[var(--color-bg-surface-hover)]/70 hover:text-[var(--color-text-secondary)]"
      >
        {trace.extractionFailed ? (
          <AlertTriangle
            className="h-3 w-3 shrink-0 text-[var(--color-badge-warn-text)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        ) : (
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              trace.eligibleCount > 0
                ? "bg-[var(--color-badge-eligible-text)]"
                : "bg-[var(--color-text-placeholder)]"
            }`}
          />
        )}
        <span className="tabular-nums">{summary}</span>
        <ChevronRight
          className={`h-3 w-3 shrink-0 opacity-60 transition-transform duration-150 ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={1.85}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reduced ? 0.1 : 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <div className="my-1.5 space-y-1 border-s border-[var(--color-border-subtle)] ps-3 py-0.5 text-[0.75rem] leading-[1.5]">
              {trace.extractedSummary && (
                <p>
                  <span className="font-medium text-[var(--color-text-secondary)]">
                    {t(lang, "trace.factsHeading")}:{" "}
                  </span>
                  <span className="text-[var(--color-text-placeholder)]">
                    {trace.extractedSummary}
                  </span>
                </p>
              )}
              {trace.needsConfirmation && trace.needsConfirmation.length > 0 && (
                <p>
                  <span className="font-medium text-[var(--color-badge-warn-text)]">
                    {t(lang, "trace.confirmHeading")}:{" "}
                  </span>
                  <span className="text-[var(--color-text-placeholder)]">
                    {trace.needsConfirmation.join(", ")}
                  </span>
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
