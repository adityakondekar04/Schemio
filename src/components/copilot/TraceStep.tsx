"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, ChevronRight, Sparkles } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { CopilotMessageTrace } from "./copilot-state";

interface TraceStepProps {
  lang: Lang;
  trace: CopilotMessageTrace;
}

/**
 * Quiet, Kobra-inspired agent reasoning/rule-check step.
 * Renders as a subtle inline disclosure line above assistant prose so
 * users can inspect exactly which facts were extracted and how many
 * official schemes were checked — without visual clutter.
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
      <div className="mb-1.5 inline-flex items-center gap-1.5 text-[0.75rem] text-[var(--color-text-secondary)]">
        {trace.extractionFailed ? (
          <AlertTriangle
            className="h-3.5 w-3.5 shrink-0 text-[var(--color-badge-warn-text)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : (
          <Check
            className="h-3.5 w-3.5 shrink-0 text-[var(--color-badge-eligible-text)]"
            strokeWidth={2}
            aria-hidden="true"
          />
        )}
        <span className="tabular-nums">{summary}</span>
      </div>
    );
  }

  return (
    <div className="mb-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="schemio-btn group inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 -ms-1.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
      >
        {trace.extractionFailed ? (
          <AlertTriangle
            className="h-3.5 w-3.5 shrink-0 text-[var(--color-badge-warn-text)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : (
          <Sparkles
            className="h-3 w-3 shrink-0 text-[var(--color-accent-muted)]"
            strokeWidth={1.85}
            aria-hidden="true"
          />
        )}
        <span className="tabular-nums">{summary}</span>
        <ChevronRight
          className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150 ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={1.75}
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
            <div className="mt-1.5 space-y-1.5 border-s-2 border-[var(--color-border-subtle)] ps-3 py-0.5 text-[0.75rem] leading-[1.5]">
              {trace.extractedSummary && (
                <p>
                  <span className="font-semibold text-[var(--color-text-heading)]">
                    {t(lang, "trace.factsHeading")}:{" "}
                  </span>
                  <span className="text-[var(--color-text-secondary)]">
                    {trace.extractedSummary}
                  </span>
                </p>
              )}
              {trace.needsConfirmation && trace.needsConfirmation.length > 0 && (
                <p>
                  <span className="font-semibold text-[var(--color-badge-warn-text)]">
                    {t(lang, "trace.confirmHeading")}:{" "}
                  </span>
                  <span className="text-[var(--color-text-secondary)]">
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
