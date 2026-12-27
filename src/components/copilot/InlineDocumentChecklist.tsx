"use client";

import { useId, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import type {
  DocumentAvailability,
  SchemeChecklistItem,
  SchemeChecklistSummary,
} from "@/lib/chat/workflow";
import type { Lang } from "@/lib/i18n";

interface InlineDocumentChecklistProps {
  lang: Lang;
  checklist: SchemeChecklistSummary;
  busy: boolean;
  onToggleAvailability: (
    docId: string,
    nextAvailability: DocumentAvailability
  ) => void;
  onAskHowToObtain: (docName: string) => void;
  onUploadVerify: (
    docId: string,
    file: File,
    consent: boolean
  ) => Promise<void>;
  onProceedToApplication?: () => void;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const COPY: Record<
  Lang,
  {
    titlePrefix: string;
    available: string;
    missing: string;
    notChecked: string;
    verified: string;
    pendingVerify: string;
    rejected: string;
    unverified: string;
    howToGet: string;
    verifyFile: string;
    consentLabel: string;
    uploadBtn: string;
    uploading: string;
    cancel: string;
    readySummary: string;
    proceedApp: string;
    stepZero: string;
    portal: string;
  }
> = {
  en: {
    titlePrefix: "Documents required for",
    available: "Available",
    missing: "Missing",
    notChecked: "Not confirmed",
    verified: "Verified",
    pendingVerify: "Verification pending",
    rejected: "Rejected / Invalid",
    unverified: "Not yet verified",
    howToGet: "How to get this?",
    verifyFile: "Upload & verify",
    consentLabel:
      "I consent to Schemio inspecting this file's format to verify readiness for my application.",
    uploadBtn: "Choose PDF / Image",
    uploading: "Reviewing document...",
    cancel: "Cancel",
    readySummary: "ready",
    proceedApp: "Guide me through applying",
    stepZero: "Step 0",
    portal: "Portal",
  },
  hi: {
    titlePrefix: "आवश्यक दस्तावेज़:",
    available: "उपलब्ध",
    missing: "लंबित",
    notChecked: "पुष्टि बाकी",
    verified: "सत्यापित",
    pendingVerify: "सत्यापन लंबित",
    rejected: "अस्वीकृत / अमान्य",
    unverified: "सत्यापन बाकी",
    howToGet: "कैसे बनवाएँ?",
    verifyFile: "अपलोड व सत्यापन",
    consentLabel:
      "मैं अपने आवेदन की तैयारी के लिए इस फ़ाइल के प्रारूप की जाँच की सहमति देता/देती हूँ।",
    uploadBtn: "PDF / फ़ोटो चुनें",
    uploading: "दस्तावेज़ की जाँच जारी...",
    cancel: "रद्द करें",
    readySummary: "तैयार",
    proceedApp: "आवेदन मार्गदर्शन देखें",
    stepZero: "चरण 0",
    portal: "पोर्टल",
  },
  mr: {
    titlePrefix: "आवश्यक कागदपत्रे:",
    available: "उपलब्ध",
    missing: "प्रलंबित",
    notChecked: "खात्री बाकी",
    verified: "पडताळणी पूर्ण",
    pendingVerify: "पडताळणी प्रलंबित",
    rejected: "नाकारले / अवैध",
    unverified: "पडताळणी बाकी",
    howToGet: "हे कसे मिळवावे?",
    verifyFile: "अपलोड व पडताळणी",
    consentLabel:
      "माझ्या अर्जाच्या तयारीसाठी या फाइलचे स्वरूप तपासण्यास माझी संमती आहे.",
    uploadBtn: "PDF / फोटो निवडा",
    uploading: "कागदपत्र तपासत आहे...",
    cancel: "रद्द करा",
    readySummary: "तयार",
    proceedApp: "अर्ज मार्गदर्शन पहा",
    stepZero: "टप्पा 0",
    portal: "पोर्टल",
  },
};

function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <svg
      aria-hidden="true"
      className="h-[20px] w-[20px] shrink-0 -rotate-90"
      viewBox="0 0 18 18"
    >
      <circle
        className="stroke-[var(--color-border-subtle)]"
        cx="9"
        cy="9"
        fill="none"
        r={r}
        strokeWidth="2.2"
      />
      <circle
        className="stroke-[var(--color-accent-solid)] transition-[stroke-dashoffset] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)]"
        cx="9"
        cy="9"
        fill="none"
        r={r}
        strokeDasharray={c}
        strokeDashoffset={total === 0 ? c : c * (1 - done / total)}
        strokeLinecap="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}

/**
 * Dynamic inline AI document checklist adapted from Kokonut UI `ai-todo`.
 * Maintains strictly separate Availability (available / missing / unknown) and
 * Verification (unverified / verification_pending / verified / rejected) states,
 * with two-way manual <-> AI synchronization and consented file verification.
 */
export function InlineDocumentChecklist({
  lang,
  checklist,
  busy,
  onToggleAvailability,
  onAskHowToObtain,
  onUploadVerify,
  onProceedToApplication,
}: InlineDocumentChecklistProps) {
  const reduced = !!useReducedMotion();
  const groupId = useId();
  const [uploadDocId, setUploadDocId] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const copy = COPY[lang] ?? COPY.en;
  const pct =
    checklist.totalCount > 0
      ? Math.round((checklist.availableCount / checklist.totalCount) * 100)
      : 0;

  const openUploader = (docId: string) => {
    setUploadDocId((curr) => (curr === docId ? null : docId));
    setConsentChecked(false);
    setUploadError(null);
  };

  const handleFileChange = async (
    docId: string,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!consentChecked) {
      setUploadError(copy.consentLabel);
      return;
    }
    setUploadError(null);
    setUploadingDocId(docId);
    try {
      await onUploadVerify(docId, file, true);
      setUploadDocId(null);
      setConsentChecked(false);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not verify document."
      );
    } finally {
      setUploadingDocId(null);
    }
  };

  const renderVerificationPill = (item: SchemeChecklistItem) => {
    if (item.verification === "verified") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-eligible-bg)] px-2 py-0.5 text-[0.6875rem] font-semibold text-[var(--color-badge-eligible-text)]">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{copy.verified}</span>
        </span>
      );
    }
    if (item.verification === "verification_pending") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{copy.pendingVerify}</span>
        </span>
      );
    }
    if (item.verification === "rejected") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-text-error)]/12 px-2 py-0.5 text-[0.6875rem] font-semibold text-[var(--color-text-error)]">
          <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{copy.rejected}</span>
        </span>
      );
    }
    if (item.availability === "available") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
          <span>{copy.unverified}</span>
        </span>
      );
    }
    return null;
  };

  return (
    <div className="mt-3.5 rounded-[22px] bg-[var(--color-bg-surface-hover)]/60 p-1 ring-1 ring-[var(--color-border-hairline)]">
      <div className="overflow-hidden rounded-[18px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] shadow-[var(--shadow-dash-surface)]">
        {/* Header with Kokonut-style progress ring & rolling count */}
        <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
          <ProgressRing
            done={checklist.availableCount}
            total={checklist.totalCount}
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[0.875rem] font-semibold text-[var(--color-text-heading)]">
              {copy.titlePrefix} {checklist.schemeName}
            </h3>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)] tabular-nums">
            <span className="font-semibold text-[var(--color-text-heading)]">
              {checklist.availableCount}/{checklist.totalCount} {copy.readySummary}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {checklist.verifiedCount} {copy.verified.toLowerCase()}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mx-4 mb-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-base)]">
          <div
            className="h-full rounded-full bg-[var(--color-accent-solid)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Interactive Checklist Items */}
        <LayoutGroup id={groupId}>
          <div className="divide-y divide-[var(--color-border-hairline)] px-2 pb-2">
            {checklist.items.map((item) => {
              const isAvailable = item.availability === "available";
              const isMissing = item.availability === "missing";
              const isUploading = uploadingDocId === item.docId;
              const isDrawerOpen = uploadDocId === item.docId;

              return (
                <motion.div
                  key={item.docId}
                  layout={reduced ? false : "position"}
                  transition={{ duration: 0.25, ease: EASE_OUT }}
                  className={`rounded-xl px-2.5 py-2.5 transition-colors ${
                    item.isActiveQuestion
                      ? "bg-[var(--color-accent-solid)]/[0.08] ring-1 ring-[var(--color-accent-solid)]/25"
                      : ""
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Two-way synced availability toggle */}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isAvailable}
                      aria-label={`${item.name}: ${
                        isAvailable ? copy.available : isMissing ? copy.missing : copy.notChecked
                      }`}
                      disabled={busy || isUploading}
                      onClick={() =>
                        onToggleAvailability(
                          item.docId,
                          isAvailable ? "missing" : "available"
                        )
                      }
                      className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                        isAvailable
                          ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                          : isMissing
                            ? "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            : "border-[var(--color-border-strong)] bg-[var(--color-bg-base)] hover:border-[var(--color-accent-solid)]"
                      }`}
                    >
                      {isAvailable ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                      ) : isMissing ? (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : null}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[0.875rem] font-medium leading-snug ${
                            isAvailable
                              ? "text-[var(--color-text-heading)]"
                              : "text-[var(--color-text-primary)]"
                          }`}
                        >
                          {item.name}
                        </span>
                        {item.isStepZero && (
                          <span className="rounded-full bg-[var(--color-accent-solid)]/14 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-[var(--color-accent-solid)]">
                            {copy.stepZero}
                          </span>
                        )}
                      </div>

                      {/* Distinct Availability + Verification status pills */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${
                            isAvailable
                              ? "bg-[var(--color-accent-solid)]/14 text-[var(--color-accent-solid)]"
                              : isMissing
                                ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                : "bg-[var(--color-bg-base)] text-[var(--color-text-secondary)]"
                          }`}
                        >
                          {isAvailable
                            ? copy.available
                            : isMissing
                              ? copy.missing
                              : copy.notChecked}
                        </span>
                        {renderVerificationPill(item)}
                      </div>

                      {item.verificationNote && (
                        <p className="mt-1 text-[0.75rem] leading-snug text-[var(--color-text-secondary)]">
                          {item.verificationNote}
                        </p>
                      )}

                      {/* Inline actions per document */}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || isUploading}
                          onClick={() => openUploader(item.docId)}
                          className="schemio-btn inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
                        >
                          <Upload className="h-3 w-3" aria-hidden="true" />
                          <span>{copy.verifyFile}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAskHowToObtain(item.name)}
                          className="schemio-btn inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[0.75rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                        >
                          <HelpCircle className="h-3 w-3" aria-hidden="true" />
                          <span>{copy.howToGet}</span>
                        </button>

                        {item.portalUrl && (
                          <a
                            href={item.portalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-7 items-center gap-1 px-1.5 text-[0.75rem] font-medium text-[var(--color-accent-solid)] no-underline hover:underline"
                          >
                            <span>{copy.portal}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {/* Consented Upload Drawer */}
                      <AnimatePresence>
                        {isDrawerOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-2.5 overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3"
                          >
                            <label className="flex cursor-pointer items-start gap-2 text-[0.75rem] leading-snug text-[var(--color-text-primary)]">
                              <input
                                type="checkbox"
                                checked={consentChecked}
                                onChange={(e) => {
                                  setConsentChecked(e.target.checked);
                                  setUploadError(null);
                                }}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-solid)]"
                              />
                              <span>{copy.consentLabel}</span>
                            </label>

                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,image/jpeg,image/png,image/webp"
                              className="sr-only"
                              onChange={(e) => void handleFileChange(item.docId, e)}
                            />

                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={!consentChecked || isUploading}
                                onClick={() => fileInputRef.current?.click()}
                                className="schemio-btn inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isUploading ? (
                                  <>
                                    <Loader2
                                      className="h-3.5 w-3.5 animate-spin"
                                      aria-hidden="true"
                                    />
                                    <span>{copy.uploading}</span>
                                  </>
                                ) : (
                                  <>
                                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{copy.uploadBtn}</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => setUploadDocId(null)}
                                className="schemio-btn inline-flex min-h-8 cursor-pointer items-center rounded-full px-2.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]"
                              >
                                {copy.cancel}
                              </button>
                            </div>

                            {uploadError && (
                              <p
                                role="alert"
                                className="mt-2 flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                              >
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{uploadError}</span>
                              </p>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </LayoutGroup>

        {/* Footer CTA when ready to proceed to application guidance */}
        {checklist.allRequiredAvailable && onProceedToApplication && (
          <div className="border-t border-[var(--color-border-hairline)] bg-[var(--color-bg-base)]/60 px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-[0.75rem] font-medium text-[var(--color-badge-eligible-text)]">
              All required documents are marked available.
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={onProceedToApplication}
              className="schemio-btn inline-flex min-h-8 cursor-pointer items-center rounded-full bg-[var(--color-accent-solid)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)]"
            >
              {copy.proceedApp}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
