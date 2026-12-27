"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  ChevronDown,
  Pencil,
  X,
} from "lucide-react";
import {
  PersonalizedSelect,
  type SelectOption,
} from "@/components/PersonalizedSelect";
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

interface FactsPanelProps {
  lang: Lang;
  facts: UserProfileFacts;
  provenance: FactProvenanceMap;
  disabled?: boolean;
  onEditFact: (fact: FactKey, value: unknown) => Promise<void>;
  onRemoveFact: (fact: FactKey) => Promise<void>;
}

/**
 * Quiet hairline key/value ledger for captured facts.
 * Replaces noisy multi-icon bordered chips with crisp rows and
 * hover-reveal edit/remove actions.
 */
export function FactsPanel({
  lang,
  facts,
  provenance,
  disabled = false,
  onEditFact,
  onRemoveFact,
}: FactsPanelProps) {
  const reduced = !!useReducedMotion();
  const [editingKey, setEditingKey] = useState<FactKey | null>(null);
  const [draftValue, setDraftValue] = useState<string>("");
  const [collapsed, setCollapsed] = useState(false);

  const entries = (Object.entries(facts) as [FactKey, unknown][]).filter(
    ([, v]) => v !== undefined && v !== null
  );

  if (entries.length === 0) {
    return null;
  }

  const beginEdit = (key: FactKey, currentValue: unknown) => {
    setEditingKey(key);
    setDraftValue(String(currentValue));
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setDraftValue("");
  };

  const commitEdit = async (key: FactKey) => {
    let parsed: unknown = draftValue.trim();
    if (BOOLEAN_FACTS.has(key)) {
      parsed = draftValue === "true";
    } else if (NUMBER_FACTS.has(key)) {
      const n = Number(draftValue);
      if (!Number.isFinite(n) || n < 0) return;
      parsed = key === "age" ? Math.round(n) : n;
    } else if (parsed === "") {
      return;
    }
    setEditingKey(null);
    await onEditFact(key, parsed);
  };

  return (
    <section
      aria-labelledby="facts-panel-heading"
      className="border-b border-[var(--color-border-hairline)] pb-3"
    >
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((prev) => !prev)}
        className="schemio-btn flex w-full cursor-pointer items-center justify-between gap-2 py-1 text-start"
      >
        <div className="flex items-center gap-2">
          <h2
            id="facts-panel-heading"
            className="text-[0.75rem] font-medium tracking-[0.01em] text-[var(--color-text-secondary)]"
          >
            {t(lang, "facts.heading")}
          </h2>
          <span className="tabular-nums text-[0.6875rem] text-[var(--color-text-placeholder)]">
            {entries.length}
          </span>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--color-text-placeholder)] transition-transform duration-150 ${
            collapsed ? "-rotate-90" : ""
          }`}
          strokeWidth={1.85}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reduced ? 0.1 : 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <ul className="mt-1 divide-y divide-[var(--color-border-hairline)]">
              {entries.map(([key, value]) => {
                const label = getFactLabel(lang, key);
                const source: FactProvenance["source"] =
                  provenance[key]?.source ?? "llm_extracted";
                const provTitle = getProvenanceLabel(lang, source);
                const isEditing = editingKey === key;

                if (isEditing) {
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
                    <li key={key} className="flex flex-wrap items-center gap-2 py-2">
                      <span
                        id={`fact-edit-label-${key}`}
                        className="text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
                      >
                        {label}
                      </span>
                      {selectOptions ? (
                        <div className="min-w-[130px] flex-1">
                          <PersonalizedSelect
                            id={`fact-edit-${key}`}
                            name={key}
                            labelId={`fact-edit-label-${key}`}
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
                            if (e.key === "Enter") void commitEdit(key);
                            if (e.key === "Escape") cancelEdit();
                          }}
                          aria-label={label}
                          className="h-7 w-24 rounded-md border border-[var(--color-border-default)] bg-[var(--color-bg-base)] px-2 text-[0.75rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                        />
                      )}
                      <div className="ms-auto flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void commitEdit(key)}
                          aria-label={t(lang, "facts.save")}
                          className="schemio-btn grid h-7 w-7 cursor-pointer place-items-center rounded-md bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          aria-label={t(lang, "facts.cancel")}
                          className="schemio-btn grid h-7 w-7 cursor-pointer place-items-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={key}
                    title={provTitle}
                    className="group flex min-h-8 items-center justify-between gap-3 py-1 text-[0.75rem]"
                  >
                    <span className="truncate text-[var(--color-text-placeholder)]">
                      {label}
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tabular-nums font-medium text-[var(--color-text-heading)]">
                        {formatFactValue(lang, key, value)}
                      </span>
                      <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-70">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => beginEdit(key, value)}
                          aria-label={t(lang, "facts.edit", { label })}
                          className="schemio-btn grid h-6 w-6 cursor-pointer place-items-center rounded-md text-[var(--color-text-placeholder)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] disabled:opacity-40"
                        >
                          <Pencil className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => void onRemoveFact(key)}
                          aria-label={t(lang, "facts.remove", { label })}
                          className="schemio-btn grid h-6 w-6 cursor-pointer place-items-center rounded-md text-[var(--color-text-placeholder)] hover:bg-[var(--color-text-error)]/12 hover:text-[var(--color-text-error)] disabled:opacity-40"
                        >
                          <X className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
