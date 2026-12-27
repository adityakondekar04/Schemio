"use client";

import { Info } from "lucide-react";

interface WhyTagProps {
  text: string;
}

/**
 * Explains why the Co-Pilot is asking the current follow-up question,
 * naming the concrete official schemes whose verdict depends on it.
 */
export function WhyTag({ text }: WhyTagProps) {
  if (!text.trim()) return null;

  return (
    <p className="mt-2 inline-flex max-w-full items-start gap-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)] px-2.5 py-1.5 text-[0.75rem] leading-[1.4] text-[var(--color-text-secondary)]">
      <Info
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}
