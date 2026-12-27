"use client";

import { HelpCircle } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { CopilotDisplayChip, CopilotStarterChip } from "./copilot-state";

interface AnswerChipsProps {
  lang: Lang;
  chips: readonly CopilotDisplayChip[];
  disabled?: boolean;
  onSelect: (chip: CopilotDisplayChip) => void;
  onNotSure: () => void;
}

/**
 * Quick-tap answer chips for the active follow-up question, plus a "Not sure"
 * option that marks the fact as asked without storing a guessed value.
 */
export function AnswerQuickChips({
  lang,
  chips,
  disabled = false,
  onSelect,
  onNotSure,
}: AnswerChipsProps) {
  return (
    <div
      role="group"
      aria-label={t(lang, "chat.chipsGroupLabel")}
      className="flex flex-wrap gap-2"
    >
      {chips.map((chip) => (
        <button
          key={`${chip.label}-${String(chip.value)}`}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip)}
          className="schemio-btn inline-flex min-h-11 cursor-pointer items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-4 py-2 text-start text-[0.875rem] font-medium text-[var(--color-text-heading)] transition-colors hover:border-[var(--color-accent-solid)] hover:bg-[var(--color-bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {chip.label}
        </button>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={onNotSure}
        className="schemio-btn inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-[var(--color-border-default)] bg-transparent px-3.5 py-2 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t(lang, "chat.notSure")}</span>
      </button>
    </div>
  );
}

interface StarterChipsProps {
  lang: Lang;
  chips: readonly CopilotStarterChip[];
  disabled?: boolean;
  onSelect: (chip: CopilotStarterChip) => void;
}

/** Localized starter scenario chips displayed before the first user turn. */
export function StarterQuickChips({
  lang,
  chips,
  disabled = false,
  onSelect,
}: StarterChipsProps) {
  if (chips.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
        {t(lang, "chat.starterTitle")}
      </p>
      <div
        role="group"
        aria-label={t(lang, "chat.chipsGroupLabel")}
        className="flex flex-wrap gap-2"
      >
        {chips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(chip)}
            className="schemio-btn inline-flex min-h-11 cursor-pointer items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-4 py-2 text-start text-[0.8125rem] font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-accent-solid)] hover:bg-[var(--color-bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
