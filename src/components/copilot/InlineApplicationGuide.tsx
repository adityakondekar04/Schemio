"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  Landmark,
  Save,
  Sparkles,
} from "lucide-react";
import type { ApplicationSchemeProgress } from "@/lib/chat/workflow";
import type { Lang } from "@/lib/i18n";
import type { SchemeGuide } from "@/lib/types/guides";
import type { SchemeRuleDocument } from "@/lib/types/rules";

interface InlineApplicationGuideProps {
  lang: Lang;
  scheme: SchemeRuleDocument;
  guide: SchemeGuide;
  progress?: ApplicationSchemeProgress;
  busy: boolean;
  onToggleStep: (schemeSlug: string, stepIndex: number, completed: boolean) => void;
  onSaveReference: (
    schemeSlug: string,
    referenceNumber: string,
    confirmed: boolean
  ) => void;
}

const COPY: Record<
  Lang,
  {
    heading: string;
    aiScopeTitle: string;
    aiScopeBody: string;
    portalScopeTitle: string;
    portalScopeBody: string;
    openPortal: string;
    refLabel: string;
    refPlaceholder: string;
    confirmCheckbox: string;
    saveRef: string;
    submittedBadge: string;
  }
> = {
  en: {
    heading: "Application Assistance",
    aiScopeTitle: "What Schemio AI helps you prepare",
    aiScopeBody:
      "Explaining eligibility rules, checking required documents, preparing form fields, and tracking your steps.",
    portalScopeTitle: "Completed on the official government portal",
    portalScopeBody:
      "OTP login, final document upload, and actual application submission must be completed by you on the official government portal.",
    openPortal: "Open Official Government Portal",
    refLabel: "Application Reference / Acknowledgement Number (optional)",
    refPlaceholder: "e.g. MH-2026-849201",
    confirmCheckbox:
      "I confirm I have submitted my application on the official government portal.",
    saveRef: "Save status",
    submittedBadge: "Submission confirmed by you",
  },
  hi: {
    heading: "आवेदन मार्गदर्शन",
    aiScopeTitle: "Schemio AI आपकी क्या मदद करता है",
    aiScopeBody:
      "पात्रता नियम समझाना, दस्तावेज़ जाँचना, फ़ॉर्म की जानकारी तैयार करना और चरणों को ट्रैक करना।",
    portalScopeTitle: "आधिकारिक सरकारी पोर्टल पर पूरा करें",
    portalScopeBody:
      "OTP लॉगिन, अंतिम दस्तावेज़ अपलोड और आवेदन जमा करना आपको स्वयं आधिकारिक सरकारी पोर्टल पर पूरा करना होगा।",
    openPortal: "आधिकारिक सरकारी पोर्टल खोलें",
    refLabel: "आवेदन संदर्भ संख्या (वैकल्पिक)",
    refPlaceholder: "उदा. MH-2026-849201",
    confirmCheckbox:
      "मैं पुष्टि करता/करती हूँ कि मैंने आधिकारिक सरकारी पोर्टल पर आवेदन जमा कर दिया है।",
    saveRef: "स्थिति सहेजें",
    submittedBadge: "आपके द्वारा आवेदन की पुष्टि",
  },
  mr: {
    heading: "अर्ज मार्गदर्शन",
    aiScopeTitle: "Schemio AI तुम्हाला काय मदत करतो",
    aiScopeBody:
      "पात्रता नियम समजावणे, आवश्यक कागदपत्रे तपासणे, फॉर्मची माहिती तयार ठेवणे आणि टप्पे ट्रॅक करणे.",
    portalScopeTitle: "अधिकृत सरकारी पोर्टलवर पूर्ण करा",
    portalScopeBody:
      "OTP लॉगिन, अंतिम कागदपत्रे अपलोड आणि अर्ज सादर करणे हे तुम्हाला स्वतः अधिकृत सरकारी पोर्टलवर पूर्ण करावे लागेल.",
    openPortal: "अधिकृत सरकारी पोर्टल उघडा",
    refLabel: "अर्ज संदर्भ क्रमांक (ऐच्छिक)",
    refPlaceholder: "उदा. MH-2026-849201",
    confirmCheckbox:
      "मी अधिकृत सरकारी पोर्टलवर माझा अर्ज सादर केल्याची पुष्टी करतो/करते.",
    saveRef: "स्थिती जतन करा",
    submittedBadge: "तुम्ही अर्जाची पुष्टी केली आहे",
  },
};

export function InlineApplicationGuide({
  lang,
  scheme,
  guide,
  progress,
  busy,
  onToggleStep,
  onSaveReference,
}: InlineApplicationGuideProps) {
  const copy = COPY[lang] ?? COPY.en;
  const completedSet = new Set(progress?.completedStepIndices ?? []);
  const [refInput, setRefInput] = useState(progress?.referenceNumber ?? "");
  const [confirmed, setConfirmed] = useState(
    Boolean(progress?.submissionConfirmed)
  );

  return (
    <div className="mt-3.5 rounded-[20px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 shadow-[var(--shadow-dash-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Landmark
            className="h-4 w-4 shrink-0 text-[var(--color-accent-solid)]"
            aria-hidden="true"
          />
          <h3 className="text-[0.9375rem] font-semibold text-[var(--color-text-heading)]">
            {copy.heading} — {scheme.name}
          </h3>
        </div>
        {progress?.submissionConfirmed && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-eligible-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-badge-eligible-text)]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.submittedBadge}</span>
          </span>
        )}
      </div>

      {/* Transparent AI vs Official Government Portal separation */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-[var(--color-bg-base)] p-2.5 text-[0.75rem]">
          <p className="flex items-center gap-1.5 font-semibold text-[var(--color-text-heading)]">
            <Sparkles
              className="h-3.5 w-3.5 text-[var(--color-accent-solid)]"
              aria-hidden="true"
            />
            <span>{copy.aiScopeTitle}</span>
          </p>
          <p className="mt-1 leading-relaxed text-[var(--color-text-secondary)]">
            {copy.aiScopeBody}
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-2.5 text-[0.75rem]">
          <p className="flex items-center gap-1.5 font-semibold text-[var(--color-text-heading)]">
            <Info className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>{copy.portalScopeTitle}</span>
          </p>
          <p className="mt-1 leading-relaxed text-[var(--color-text-secondary)]">
            {copy.portalScopeBody}
          </p>
        </div>
      </div>

      {/* Step-by-step interactive preparation guide */}
      <ol className="mt-3.5 space-y-2">
        {guide.applicationSteps.map((step, idx) => {
          const done = completedSet.has(idx);
          const title = step.title[lang] || step.title.en;
          const desc = step.description[lang] || step.description.en;
          return (
            <li
              key={idx}
              className="flex items-start gap-2.5 rounded-xl bg-[var(--color-bg-base)] px-3 py-2.5"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                disabled={busy}
                onClick={() => onToggleStep(scheme.slug, idx, !done)}
                className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                  done
                    ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                    : "border-[var(--color-border-strong)] bg-[var(--color-bg-elevated)]"
                }`}
              >
                {done && <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />}
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[0.8125rem] font-semibold ${
                    done
                      ? "line-through text-[var(--color-text-secondary)]"
                      : "text-[var(--color-text-heading)]"
                  }`}
                >
                  {idx + 1}. {title}
                </p>
                <p className="mt-0.5 text-[0.75rem] leading-relaxed text-[var(--color-text-secondary)]">
                  {desc}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Official Government Portal launch CTA */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <a
          href={scheme.officialPortalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="schemio-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)] px-4 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] no-underline hover:opacity-95"
        >
          <span>{copy.openPortal}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Explicit user-confirmed submission & reference tracker */}
      <div className="mt-4 border-t border-[var(--color-border-hairline)] pt-3">
        <label
          htmlFor={`app-ref-${scheme.slug}`}
          className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
        >
          {copy.refLabel}
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            id={`app-ref-${scheme.slug}`}
            type="text"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder={copy.refPlaceholder}
            className="min-h-9 min-w-[180px] flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.8125rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveReference(scheme.slug, refInput, confirmed)}
            className="schemio-btn inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.saveRef}</span>
          </button>
        </div>
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-[0.75rem] text-[var(--color-text-secondary)]">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-solid)]"
          />
          <span>{copy.confirmCheckbox}</span>
        </label>
      </div>
    </div>
  );
}
