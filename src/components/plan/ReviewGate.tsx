"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Hand,
  MessageSquare,
  Pencil,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  COPILOT_LANG_KEY,
  COPILOT_SESSION_KEY,
  computeVerdictCounts,
  type CopilotSessionPayload,
  type CopilotTurnPayload,
} from "@/components/copilot/copilot-state";
import {
  PersonalizedSelect,
  type SelectOption,
} from "@/components/PersonalizedSelect";
import { SchemioLogo } from "@/components/SchemioLogo";
import type { SchemeEvaluation } from "@/lib/engine";
import {
  formatFactValue,
  getFactLabel,
  getProvenanceLabel,
  t,
  type Lang,
} from "@/lib/i18n";
import type {
  FactKey,
  FactProvenance,
  FactProvenanceMap,
  UserProfileFacts,
} from "@/lib/types/facts";

const ENUM_OPTIONS: Partial<Record<FactKey, string[]>> = {
  gender: ["female", "male", "other"],
  residence_area: ["rural", "urban"],
  category: ["general", "obc", "sc", "st", "ews", "nt_vjnt"],
  income_band: ["under_1l", "1l_2_5l", "2_5l_5l", "5l_8l", "above_8l"],
  occupation: [
    "farmer",
    "student",
    "unemployed",
    "self_employed",
    "salaried_private",
    "salaried_govt",
    "homemaker",
    "retired",
  ],
  disability_type: [
    "locomotor",
    "visual",
    "hearing",
    "intellectual",
    "multiple",
    "other",
  ],
};

const BOOLEAN_FACTS = new Set<FactKey>([
  "is_bpl",
  "owns_agricultural_land",
  "has_disability",
  "owns_four_wheeler",
  "is_income_tax_payer",
  "has_govt_employee_in_family",
  "receiving_other_state_pension",
  "has_aadhaar",
  "has_aadhaar_bank_seeded",
  "has_udid_card",
  "has_disability_certificate",
  "has_income_certificate",
  "has_domicile_certificate",
  "has_ration_card",
  "has_caste_certificate",
]);

const NUMBER_FACTS = new Set<FactKey>([
  "age",
  "annual_family_income_inr",
  "land_hectares",
  "disability_percentage",
  "months_since_last_aid_received",
]);

function ProvenanceIcon({ source }: { source: FactProvenance["source"] }) {
  switch (source) {
    case "user_verified":
      return <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "chip_selected":
      return <Hand className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function ReviewGate() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [facts, setFacts] = useState<UserProfileFacts>({});
  const [provenance, setProvenance] = useState<FactProvenanceMap>({});
  const [schemes, setSchemes] = useState<SchemeEvaluation[]>([]);
  const [confirmedRows, setConfirmedRows] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingKey, setEditingKey] = useState<FactKey | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [savingFact, setSavingFact] = useState<FactKey | null>(null);

  const [isConfirmed, setIsConfirmed] = useState(false);
  const [checkboxError, setCheckboxError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const checkboxRef = useRef<HTMLInputElement>(null);
  const startOverDialogRef = useRef<HTMLDialogElement>(null);

  const hydrateSession = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/chat/session?id=${encodeURIComponent(id)}`, {
        method: "GET",
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: CopilotSessionPayload }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        setLoadError(
          (json && !json.ok ? json.error?.message : undefined) ??
            t("en", "review.missingSession")
        );
        return;
      }

      const data = json.data;
      setSessionId(data.sessionId);
      setLang(data.language);
      setFacts(data.facts ?? data.seededFacts ?? {});
      setProvenance(data.provenance ?? {});
      setSchemes(data.evaluationSnapshot?.schemes ?? []);

      // Default pre-confirmed status for already user_verified rows
      const initialConfirmed: Record<string, boolean> = {};
      for (const [k, prov] of Object.entries(data.provenance ?? {})) {
        if (prov?.source === "user_verified") {
          initialConfirmed[k] = true;
        }
      }
      setConfirmedRows(initialConfirmed);
    } catch {
      setLoadError("Network error loading your session. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const storedLang = window.localStorage.getItem(COPILOT_LANG_KEY);
      if (storedLang === "en" || storedLang === "hi" || storedLang === "mr") {
        setLang(storedLang);
      }
      const storedSession = window.sessionStorage.getItem(COPILOT_SESSION_KEY);
      if (!storedSession) {
        setLoading(false);
        return;
      }
      void hydrateSession(storedSession);
    } catch {
      setLoading(false);
    }
  }, [hydrateSession]);

  const factEntries = useMemo(
    () =>
      (Object.entries(facts) as [FactKey, unknown][]).filter(
        ([, v]) => v !== undefined && v !== null
      ),
    [facts]
  );

  const counts = useMemo(() => computeVerdictCounts(schemes), [schemes]);

  const beginEdit = (key: FactKey, currentValue: unknown) => {
    setEditingKey(key);
    setDraftValue(String(currentValue));
    setSubmitError(null);
  };

  const commitEdit = async (key: FactKey) => {
    if (!sessionId) return;
    let parsed: unknown = draftValue.trim();
    if (BOOLEAN_FACTS.has(key)) {
      parsed = draftValue === "true";
    } else if (NUMBER_FACTS.has(key)) {
      const num = Number(draftValue);
      if (!Number.isFinite(num) || num < 0) return;
      parsed = key === "age" ? Math.round(num) : num;
    } else if (parsed === "") {
      return;
    }

    setEditingKey(null);
    setSavingFact(key);
    setSubmitError(null);
    try {
      const res = await fetch("/api/chat/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          directFactPatch: { [key]: parsed },
          verified: true,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: CopilotTurnPayload }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        setSubmitError(
          (json && !json.ok ? json.error?.message : undefined) ??
            "Could not save your change."
        );
        return;
      }

      const nextCounts = computeVerdictCounts(json.data.schemes);
      setFacts(json.data.mergedFacts);
      setProvenance(json.data.provenance);
      setSchemes(json.data.schemes);
      setConfirmedRows((prev) => ({ ...prev, [key]: true }));
      setAnnouncement(
        t(lang, "review.eligibilityUpdated", { count: nextCounts.eligible })
      );
    } catch {
      setSubmitError("Network error updating detail. Please try again.");
    } finally {
      setSavingFact(null);
    }
  };

  const toggleRowConfirmed = (key: FactKey) => {
    setConfirmedRows((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApprove = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !sessionId) return;
    setSubmitError(null);

    if (!isConfirmed) {
      const msg = t(lang, "review.checkboxRequired");
      setCheckboxError(msg);
      setAnnouncement(msg);
      checkboxRef.current?.focus();
      return;
    }

    setCheckboxError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/plan/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          approvedFacts: facts,
          confirmed: true,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { checklistToken: string } }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        const msg =
          (json && !json.ok ? json.error?.message : undefined) ??
          "Could not approve your plan. Please try again.";
        setSubmitError(msg);
        setAnnouncement(msg);
        return;
      }

      router.push(`/plan/${encodeURIComponent(json.data.checklistToken)}`);
    } catch {
      const msg = "Network error approving your plan. Please try again.";
      setSubmitError(msg);
      setAnnouncement(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmStartOver = () => {
    try {
      window.sessionStorage.removeItem(COPILOT_SESSION_KEY);
    } catch {
      // Ignore blocked storage
    }
    startOverDialogRef.current?.close();
    router.push("/copilot");
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--color-bg-dash-canvas)] text-[var(--color-text-primary)]">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/copilot"
              className="schemio-btn inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, "review.backToCopilot")}</span>
            </Link>
          </div>
          <Link
            href="/"
            aria-label="Schemio home"
            className="inline-flex items-center gap-2 text-[var(--color-text-heading)] no-underline"
          >
            <SchemioLogo className="h-[22px] w-[22px]" />
            <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">
              Schemio
            </span>
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="space-y-4 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]">
            <div className="h-7 w-72 animate-pulse rounded-lg bg-[var(--color-bg-auth-pill)]" />
            <div className="h-4 w-96 max-w-full animate-pulse rounded-lg bg-[var(--color-bg-auth-pill)]" />
            <div className="mt-6 space-y-3">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-12 w-full animate-pulse rounded-xl bg-[var(--color-bg-auth-pill)]"
                />
              ))}
            </div>
          </div>
        ) : !sessionId || loadError ? (
          <div className="mx-auto max-w-lg space-y-4 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-8 text-center shadow-[var(--shadow-dash-surface)]">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--color-badge-warn-bg)] text-[var(--color-badge-warn-text)]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-[1.25rem] font-semibold text-[var(--color-text-heading)]">
              {t(lang, "review.stubTitle")}
            </h1>
            <p className="text-[0.9375rem] text-[var(--color-text-secondary)]">
              {loadError ?? t(lang, "review.missingSession")}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link
                href="/copilot"
                className="schemio-btn schemio-btn-primary inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{t(lang, "review.backToCopilot")}</span>
              </Link>
              <Link
                href="/dashboard"
                className="schemio-btn inline-flex min-h-11 items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-5 text-[0.875rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
              >
                {t(lang, "review.openDashboard")}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleApprove} noValidate className="space-y-6">
            {/* Heading & Live Summary Pills */}
            <section className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <h1 className="text-[1.5rem] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--color-text-heading)]">
                    {t(lang, "review.heading")}
                  </h1>
                  <p className="max-w-[60ch] text-[0.9375rem] leading-[1.5] text-[var(--color-text-secondary)]">
                    {t(lang, "review.subheading")}
                  </p>
                </div>

                {schemes.length > 0 && (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <span className="inline-flex items-center rounded-full bg-[var(--color-badge-eligible-bg)] px-3 py-1 text-[0.75rem] font-semibold tabular-nums text-[var(--color-badge-eligible-text)]">
                      {t(lang, "review.summaryEligible", {
                        count: counts.eligible,
                      })}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[var(--color-badge-warn-bg)] px-3 py-1 text-[0.75rem] font-semibold tabular-nums text-[var(--color-badge-warn-text)]">
                      {t(lang, "review.summaryNeedsInfo", {
                        count: counts.needsInfo,
                      })}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[var(--color-badge-muted-bg)] px-3 py-1 text-[0.75rem] font-medium tabular-nums text-[var(--color-badge-muted-text)]">
                      {t(lang, "review.summaryIneligible", {
                        count: counts.ineligible,
                      })}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Semantic Fact Review Table */}
            <section className="overflow-hidden rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] shadow-[var(--shadow-dash-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-start text-[0.875rem]">
                  <thead>
                    <tr className="border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/70 text-[0.75rem] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">
                      <th scope="col" className="px-5 py-3 text-start">
                        {t(lang, "review.colDetail")}
                      </th>
                      <th scope="col" className="px-5 py-3 text-start">
                        {t(lang, "review.colValue")}
                      </th>
                      <th scope="col" className="px-5 py-3 text-start">
                        {t(lang, "review.colSource")}
                      </th>
                      <th scope="col" className="px-5 py-3 text-end">
                        {t(lang, "review.colStatus")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]/70">
                    {factEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-5 py-8 text-center text-[var(--color-text-secondary)]"
                        >
                          {t(lang, "facts.empty")}
                        </td>
                      </tr>
                    ) : (
                      factEntries.map(([key, value]) => {
                        const label = getFactLabel(lang, key);
                        const prov = provenance[key];
                        const source: FactProvenance["source"] =
                          prov?.source ?? "llm_extracted";
                        const lowConfidence =
                          source === "llm_extracted" &&
                          typeof prov?.confidence === "number" &&
                          prov.confidence < 0.8;
                        const rowConfirmed = confirmedRows[key] === true;
                        const isEditing = editingKey === key;
                        const isSaving = savingFact === key;

                        const enumVals = ENUM_OPTIONS[key];
                        const isBool = BOOLEAN_FACTS.has(key);
                        const isNum = NUMBER_FACTS.has(key);
                        const selectOptions: SelectOption[] | null = isBool
                          ? [
                              { value: "true", label: t(lang, "facts.booleanYes") },
                              { value: "false", label: t(lang, "facts.booleanNo") },
                            ]
                          : enumVals
                            ? enumVals.map((v) => ({
                                value: v,
                                label: formatFactValue(lang, key, v),
                              }))
                            : null;

                        return (
                          <tr
                            key={key}
                            className={
                              lowConfidence && !rowConfirmed
                                ? "bg-[var(--color-badge-warn-bg)]/35"
                                : ""
                            }
                          >
                            <th
                              scope="row"
                              className="px-5 py-3.5 text-start font-medium text-[var(--color-text-heading)]"
                            >
                              {label}
                            </th>

                            <td className="px-5 py-3.5">
                              {isEditing ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  {selectOptions ? (
                                    <div className="min-w-[160px]">
                                      <span
                                        id={`rev-edit-label-${key}`}
                                        className="sr-only"
                                      >
                                        {label}
                                      </span>
                                      <PersonalizedSelect
                                        id={`rev-edit-${key}`}
                                        name={key}
                                        labelId={`rev-edit-label-${key}`}
                                        value={draftValue}
                                        onChange={setDraftValue}
                                        options={selectOptions}
                                        placeholder={label}
                                      />
                                    </div>
                                  ) : (
                                    <input
                                      type={isNum ? "number" : "text"}
                                      min={isNum ? 0 : undefined}
                                      max={
                                        key === "age"
                                          ? 120
                                          : key === "disability_percentage"
                                            ? 100
                                            : undefined
                                      }
                                      value={draftValue}
                                      onChange={(e) => setDraftValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void commitEdit(key);
                                        }
                                        if (e.key === "Escape") {
                                          setEditingKey(null);
                                        }
                                      }}
                                      aria-label={label}
                                      className="auth-input h-9 w-36 rounded-lg px-3 text-[0.875rem]"
                                    />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void commitEdit(key)}
                                    aria-label={t(lang, "facts.save")}
                                    className="schemio-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingKey(null)}
                                    aria-label={t(lang, "facts.cancel")}
                                    className="schemio-btn inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]"
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[var(--color-text-heading)]">
                                    {isSaving
                                      ? "…"
                                      : formatFactValue(lang, key, value)}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => beginEdit(key, value)}
                                    aria-label={t(lang, "facts.edit", { label })}
                                    className="schemio-btn grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </td>

                            <td className="px-5 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
                                  <ProvenanceIcon source={source} />
                                  <span>{getProvenanceLabel(lang, source)}</span>
                                </span>
                                {lowConfidence && !rowConfirmed && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-warn-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-badge-warn-text)]">
                                    <AlertTriangle
                                      className="h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>{t(lang, "review.doubleCheck")}</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-5 py-3.5 text-end">
                              <button
                                type="button"
                                aria-pressed={rowConfirmed}
                                onClick={() => toggleRowConfirmed(key)}
                                className={`schemio-btn inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-3 text-[0.75rem] font-semibold ${
                                  rowConfirmed
                                    ? "bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]"
                                    : "border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                                }`}
                              >
                                {rowConfirmed && (
                                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {rowConfirmed
                                    ? t(lang, "review.confirmedBadge")
                                    : t(lang, "review.confirmRow")}
                                </span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Confirmation Checkbox & Actions */}
            <section className="space-y-4 rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]">
              <div className="space-y-2">
                <label
                  htmlFor="review-confirm-checkbox"
                  className="flex cursor-pointer items-start gap-3 text-[0.9375rem] font-medium text-[var(--color-text-heading)]"
                >
                  <input
                    ref={checkboxRef}
                    id="review-confirm-checkbox"
                    type="checkbox"
                    checked={isConfirmed}
                    onChange={(e) => {
                      setIsConfirmed(e.target.checked);
                      if (e.target.checked && checkboxError) {
                        setCheckboxError(null);
                      }
                    }}
                    aria-invalid={checkboxError ? "true" : "false"}
                    aria-describedby={
                      checkboxError ? "review-confirm-error" : undefined
                    }
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-accent-solid)]"
                  />
                  <span>{t(lang, "review.checkboxLabel")}</span>
                </label>

                {checkboxError && (
                  <p
                    id="review-confirm-error"
                    className="flex items-center gap-1.5 ps-7 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{checkboxError}</span>
                  </p>
                )}

                {submitError && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 pt-1 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{submitError}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => startOverDialogRef.current?.showModal()}
                  className="schemio-btn inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-5 text-[0.875rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t(lang, "review.startOver")}</span>
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="schemio-btn schemio-btn-primary inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-6 text-[0.9375rem] font-semibold text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span>
                    {isSubmitting
                      ? t(lang, "review.approving")
                      : t(lang, "review.approveCta")}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </section>
          </form>
        )}
      </main>

      {/* Native <dialog> Start-Over Confirmation */}
      <dialog
        ref={startOverDialogRef}
        aria-labelledby="start-over-title"
        onClick={(e) => {
          if (e.target === startOverDialogRef.current) {
            startOverDialogRef.current?.close();
          }
        }}
        className="m-auto w-[min(92vw,420px)] rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6 text-[var(--color-text-primary)] shadow-2xl backdrop:bg-black/40"
      >
        <h2
          id="start-over-title"
          className="text-[1.125rem] font-semibold text-[var(--color-text-heading)]"
        >
          {t(lang, "review.startOverTitle")}
        </h2>
        <p className="mt-2 text-[0.875rem] leading-[1.5] text-[var(--color-text-secondary)]">
          {t(lang, "review.startOverBody")}
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => startOverDialogRef.current?.close()}
            className="schemio-btn min-h-10 cursor-pointer rounded-full border border-[var(--color-border-subtle)] px-4 text-[0.875rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
          >
            {t(lang, "review.cancel")}
          </button>
          <button
            type="button"
            onClick={handleConfirmStartOver}
            className="schemio-btn min-h-10 cursor-pointer rounded-full bg-[var(--color-text-error)] px-4 text-[0.875rem] font-semibold text-white hover:opacity-90"
          >
            {t(lang, "review.startOver")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
