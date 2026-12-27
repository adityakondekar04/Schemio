import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { SchemioLogo } from "@/components/SchemioLogo";

export default function PlanNotFound() {
  return (
    <main
      id="main-content"
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--color-bg-dash-canvas)] px-5 py-12 text-[var(--color-text-primary)]"
    >
      <div className="w-full max-w-md space-y-5 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-8 text-center shadow-[var(--shadow-dash-surface)]">
        <div className="mx-auto flex items-center justify-center gap-2 text-[var(--color-text-heading)]">
          <SchemioLogo className="h-[24px] w-[24px]" />
          <span className="text-[1rem] font-semibold">Schemio</span>
        </div>
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--color-badge-warn-bg)] text-[var(--color-badge-warn-text)]">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-[1.25rem] font-semibold text-[var(--color-text-heading)]">
            Action plan not found
          </h1>
          <p className="text-[0.875rem] leading-[1.55] text-[var(--color-text-secondary)]">
            This plan link may be invalid, expired, or removed. Start a new
            check in Co-Pilot to generate a fresh verified checklist.
          </p>
        </div>
        <Link
          href="/copilot"
          className="schemio-btn schemio-btn-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-6 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Co-Pilot</span>
        </Link>
      </div>
    </main>
  );
}
