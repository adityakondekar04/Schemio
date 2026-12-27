"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, LayoutDashboard, ShieldCheck } from "lucide-react";
import { COPILOT_LANG_KEY } from "@/components/copilot/copilot-state";
import { t, type Lang } from "@/lib/i18n";

export default function CopilotReviewStubPage() {
  const [lang, setLang] = useState<Lang>("en");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(COPILOT_LANG_KEY);
      if (stored === "en" || stored === "hi" || stored === "mr") {
        setLang(stored);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  return (
    <main
      id="main-content"
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-bg-base)] px-5 py-12"
    >
      <div className="w-full max-w-[520px] space-y-5 rounded-3xl border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-7 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--color-accent-solid)]/12 text-[var(--color-accent-solid)]">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]">
            {t(lang, "review.stubTitle")}
          </h1>
          <p className="text-[0.9375rem] leading-[1.55] text-[var(--color-text-secondary)]">
            {t(lang, "review.stubSubtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/copilot"
            className="schemio-btn inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t(lang, "review.backToCopilot")}</span>
          </Link>
          <Link
            href="/dashboard"
            className="schemio-btn inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-base)] px-5 text-[0.875rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            <span>{t(lang, "review.openDashboard")}</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
