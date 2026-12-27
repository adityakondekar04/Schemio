"use client";

import { motion, useReducedMotion } from "motion/react";
import { t, type Lang } from "@/lib/i18n";
import type { CopilotDisplayChip, CopilotNextQuestion } from "./copilot-state";

interface QuestionCardProps {
  lang: Lang;
  question: CopilotNextQuestion;
  disabled?: boolean;
  onSelect: (chip: CopilotDisplayChip) => void;
  onNotSure: () => void;
}

/**
 * Compact Kobra-inspired human-in-the-loop Question Card docked directly
 * above the composer. Presents the exact next high-info-gain question,
 * its scheme rationale, and crisp tappable choices without stealing viewport
 * height from the conversation.
 */
export function QuestionCard({
  lang,
  question,
  disabled = false,
  onSelect,
  onNotSure,
}: QuestionCardProps) {
  const reduced = !!useReducedMotion();

  return (
    <motion.div
      key={question.fact}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
      transition={{ duration: reduced ? 0.1 : 0.2, ease: [0.23, 1, 0.32, 1] }}
      className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 shadow-[var(--shadow-dash-surface)]"
    >
      <div className="space-y-0.5">
        <p className="text-[0.875rem] font-semibold leading-[1.35] text-[var(--color-text-heading)]">
          {question.prompt}
        </p>
        {question.why && (
          <p className="text-[0.75rem] leading-[1.4] text-[var(--color-text-secondary)]">
            {question.why}
          </p>
        )}
      </div>

      <div
        role="group"
        aria-label={t(lang, "chat.chipsGroupLabel")}
        className="mt-2.5 flex flex-wrap items-center gap-1.5"
      >
        {question.chips.map((chip) => (
          <button
            key={`${chip.label}-${String(chip.value)}`}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(chip)}
            className="schemio-btn inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-base)] px-3.5 text-[0.8125rem] font-medium text-[var(--color-text-heading)] transition-colors hover:border-[var(--color-accent-solid)] hover:bg-[var(--color-bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {chip.label}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled}
          onClick={onNotSure}
          className="schemio-btn inline-flex min-h-9 cursor-pointer items-center rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t(lang, "chat.notSure")}
        </button>
      </div>
    </motion.div>
  );
}
