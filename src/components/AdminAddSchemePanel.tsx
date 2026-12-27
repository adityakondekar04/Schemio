"use client";

import Link from "next/link";
import React, { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import rawDocuments from "@/data/documents.json";
import { ILLUSTRATION_PRESETS } from "@/lib/schemes/media";
import { DocumentsMapSchema } from "@/lib/types/documents";

const DOC_LIST = Object.values(DocumentsMapSchema.parse(rawDocuments));

const TAG_OPTIONS = [
  { id: "scholarship", label: "Scholarship" },
  { id: "student", label: "Education / Student" },
  { id: "pwd", label: "Disability (PwD)" },
  { id: "farmer", label: "Farmers" },
  { id: "women", label: "Women" },
  { id: "income", label: "Income / EWS" },
  { id: "pension", label: "Pension" },
];

const OCCUPATION_OPTIONS = [
  { id: "student", label: "Student" },
  { id: "farmer", label: "Farmer" },
  { id: "salaried_private", label: "Salaried (Private)" },
  { id: "salaried_govt", label: "Salaried (Govt)" },
  { id: "self_employed", label: "Self-employed" },
  { id: "homemaker", label: "Homemaker" },
  { id: "unemployed", label: "Unemployed" },
  { id: "retired", label: "Retired" },
];

const CATEGORY_OPTIONS = [
  { id: "general", label: "General" },
  { id: "ews", label: "EWS" },
  { id: "obc", label: "OBC" },
  { id: "sc", label: "SC" },
  { id: "st", label: "ST" },
  { id: "nt_vjnt", label: "NT-VJNT" },
];

interface StepDraft {
  title: string;
  description: string;
  mode: "online" | "hybrid" | "in_person";
}

interface PublishSuccess {
  slug: string;
  name: string;
  subscribersEvaluated: number;
  eligibleMatched: number;
  sentCount: number;
  failedCount: number;
}

interface AdminAddSchemePanelProps {
  adminEmail: string;
  onSchemePublished: (slug: string) => Promise<void>;
  onViewAllSchemes?: () => void;
}

export function AdminAddSchemePanel({
  adminEmail,
  onSchemePublished,
  onViewAllSchemes,
}: AdminAddSchemePanelProps) {
  const reduced = !!useReducedMotion();
  const [name, setName] = useState("");
  const [nameHi, setNameHi] = useState("");
  const [nameMr, setNameMr] = useState("");
  const [department, setDepartment] = useState(
    "Directorate of Higher Education, Maharashtra"
  );
  const [level, setLevel] = useState<"state" | "central">("state");
  const [stateName, setStateName] = useState("Maharashtra");
  const [benefitSummary, setBenefitSummary] = useState("");
  const [overview, setOverview] = useState("");
  const [applicationMode, setApplicationMode] = useState<
    "online_only" | "hybrid" | "in_person_required"
  >("online_only");
  const [officialPortalUrl, setOfficialPortalUrl] = useState(
    "https://mahadbt.maharashtra.gov.in"
  );
  const [deadlineType, setDeadlineType] = useState<"rolling" | "fixed">(
    "rolling"
  );
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineLabel, setDeadlineLabel] = useState("Open year-round");
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "scholarship",
    "student",
  ]);
  const [selectedDocs, setSelectedDocs] = useState<string[]>([
    "aadhaar_card",
    "income_certificate",
    "bonafide_certificate",
    "bank_passbook",
  ]);

  // Eligibility rule builder fields
  const [eligState, setEligState] = useState("Maharashtra");
  const [eligOccupations, setEligOccupations] = useState<string[]>(["student"]);
  const [maxIncome, setMaxIncome] = useState("800000");
  const [minAge, setMinAge] = useState("");
  const [maxAge, setMaxAge] = useState("");
  const [gender, setGender] = useState<"any" | "female" | "male">("any");
  const [minDisabilityPct, setMinDisabilityPct] = useState("");
  const [eligCategories, setEligCategories] = useState<string[]>([]);
  const [bplOnly, setBplOnly] = useState(false);

  // Steps + YouTube
  const [steps, setSteps] = useState<StepDraft[]>([
    {
      title: "Register on the official portal",
      description:
        "Create your applicant profile using Aadhaar OTP and link your active bank account.",
      mode: "online",
    },
    {
      title: "Upload documents and submit application",
      description:
        "Upload your income, bonafide, and identity certificates, verify details, and save the acknowledgement receipt.",
      mode: "online",
    },
  ]);
  const [youtubeUrl, setYoutubeUrl] = useState("");

  // Card Cover Image (preset SVG illustration OR custom uploaded file)
  const [coverImageUrl, setCoverImageUrl] = useState<string>(
    ILLUSTRATION_PRESETS[0]!.url
  );
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [notifyEligibleUsers, setNotifyEligibleUsers] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<PublishSuccess | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleItem = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string
  ) => {
    setter(
      list.includes(value) ? list.filter((i) => i !== value) : [...list, value]
    );
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 600 * 1024) {
      setError("Please upload an image under 600 KB (PNG, JPG, WEBP, or SVG).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCoverImageUrl(reader.result);
        setUploadedFileName(file.name);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim() || !benefitSummary.trim() || !overview.trim()) {
      setError(
        "Please fill in the scholarship/scheme name, benefit summary, and description."
      );
      return;
    }
    if (selectedDocs.length === 0) {
      setError("Select at least one required document.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        ...(nameHi.trim() ? { nameHi: nameHi.trim() } : {}),
        ...(nameMr.trim() ? { nameMr: nameMr.trim() } : {}),
        department: department.trim(),
        level,
        ...(level === "state" ? { state: stateName.trim() } : {}),
        benefitSummary: benefitSummary.trim(),
        overview: overview.trim(),
        applicationMode,
        officialPortalUrl: officialPortalUrl.trim(),
        deadlineType,
        ...(deadlineType === "fixed" && deadlineDate
          ? { deadlineDate }
          : {}),
        deadlineLabel: deadlineLabel.trim() || "Open year-round",
        tags: selectedTags.length > 0 ? selectedTags : ["scholarship"],
        requiredDocuments: selectedDocs,
        eligibility: {
          ...(eligState.trim() ? { state: eligState.trim() } : {}),
          ...(eligOccupations.length > 0
            ? { occupations: eligOccupations }
            : {}),
          ...(maxIncome.trim() && Number(maxIncome) > 0
            ? { maxAnnualIncome: Math.floor(Number(maxIncome)) }
            : {}),
          ...(minAge.trim() && Number(minAge) >= 0
            ? { minAge: Math.floor(Number(minAge)) }
            : {}),
          ...(maxAge.trim() && Number(maxAge) > 0
            ? { maxAge: Math.floor(Number(maxAge)) }
            : {}),
          gender,
          ...(minDisabilityPct.trim() && Number(minDisabilityPct) > 0
            ? { minDisabilityPct: Math.floor(Number(minDisabilityPct)) }
            : {}),
          ...(eligCategories.length > 0 ? { categories: eligCategories } : {}),
          bplOnly,
        },
        applicationSteps: steps.filter(
          (s) => s.title.trim().length >= 2 && s.description.trim().length >= 4
        ),
        ...(youtubeUrl.trim() ? { youtubeUrl: youtubeUrl.trim() } : {}),
        ...(coverImageUrl ? { coverImageUrl } : {}),
        notifyEligibleUsers,
      };

      const res = await fetch("/api/admin/schemes/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              scheme: { slug: string; name: string };
              notifications?: {
                subscribersEvaluated: number;
                eligibleMatched: number;
                sentCount: number;
                failedCount: number;
              } | null;
            };
          }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        throw new Error(
          (json && !json.ok ? json.error?.message : undefined) ??
            "Could not publish scheme."
        );
      }

      setSuccess({
        slug: json.data.scheme.slug,
        name: json.data.scheme.name,
        subscribersEvaluated:
          json.data.notifications?.subscribersEvaluated ?? 0,
        eligibleMatched: json.data.notifications?.eligibleMatched ?? 0,
        sentCount: json.data.notifications?.sentCount ?? 0,
        failedCount: json.data.notifications?.failedCount ?? 0,
      });
      setToastOpen(true);

      // Reset primary inputs for adding another scheme cleanly
      setName("");
      setNameHi("");
      setNameMr("");
      setBenefitSummary("");
      setOverview("");
      setYoutubeUrl("");

      await onSchemePublished(json.data.scheme.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not publish scholarship."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Admin Scholarship & Scheme Studio"
      className="space-y-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-6 shadow-[var(--shadow-dash-surface)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-hairline)] pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)]/14 px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-accent-solid)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Admin Access · {adminEmail}</span>
          </div>
          <h2 className="mt-2 font-serif text-[1.5rem] font-normal tracking-[-0.02em] text-[var(--color-text-heading)]">
            Publish New Scholarship or Scheme
          </h2>
          <p className="mt-1 text-[0.875rem] text-[var(--color-text-secondary)]">
            Published schemes immediately appear on all citizen dashboards, Co-Pilot
            eligibility evaluations, and trigger alerts to eligible users.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Basic Details */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="admin-scheme-name"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Scholarship / Scheme Name *
            </label>
            <input
              id="admin-scheme-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Maharashtra Merit Engineering Scholarship 2026"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-name-hi"
              className="block text-[0.8125rem] font-medium text-[var(--color-text-secondary)]"
            >
              Hindi Name (optional)
            </label>
            <input
              id="admin-name-hi"
              type="text"
              value={nameHi}
              onChange={(e) => setNameHi(e.target.value)}
              placeholder="महाराष्ट्र मेरिट छात्रवृत्ति"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-name-mr"
              className="block text-[0.8125rem] font-medium text-[var(--color-text-secondary)]"
            >
              Marathi Name (optional)
            </label>
            <input
              id="admin-name-mr"
              type="text"
              value={nameMr}
              onChange={(e) => setNameMr(e.target.value)}
              placeholder="महाराष्ट्र गुणवत्ता शिष्यवृत्ती"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-dept"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Department / Ministry *
            </label>
            <input
              id="admin-dept"
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="admin-level"
                className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
              >
                Level *
              </label>
              <select
                id="admin-level"
                value={level}
                onChange={(e) =>
                  setLevel(e.target.value as "state" | "central")
                }
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
              >
                <option value="state">State</option>
                <option value="central">Central</option>
              </select>
            </div>

            {level === "state" && (
              <div>
                <label
                  htmlFor="admin-state"
                  className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  State *
                </label>
                <input
                  id="admin-state"
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
                />
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="admin-benefit"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Benefit Summary *
            </label>
            <input
              id="admin-benefit"
              type="text"
              required
              value={benefitSummary}
              onChange={(e) => setBenefitSummary(e.target.value)}
              placeholder="e.g. ₹25,000/year tuition reimbursement + ₹1,500/month maintenance stipend via DBT"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="admin-overview"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Full Description & Overview *
            </label>
            <textarea
              id="admin-overview"
              required
              rows={3}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              placeholder="Explain who this scholarship supports, how funds are disbursed, and key highlights..."
              className="mt-1.5 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3.5 text-[0.875rem] text-[var(--color-text-heading)] focus:border-[var(--color-accent-solid)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-portal"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Official Application Portal URL *
            </label>
            <input
              id="admin-portal"
              type="url"
              required
              value={officialPortalUrl}
              onChange={(e) => setOfficialPortalUrl(e.target.value)}
              placeholder="https://mahadbt.maharashtra.gov.in"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-mode"
              className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
            >
              Application Mode
            </label>
            <select
              id="admin-mode"
              value={applicationMode}
              onChange={(e) =>
                setApplicationMode(
                  e.target.value as
                    | "online_only"
                    | "hybrid"
                    | "in_person_required"
                )
              }
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
            >
              <option value="online_only">100% Online</option>
              <option value="hybrid">Hybrid (Online + Verification)</option>
              <option value="in_person_required">In-Person Visit</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="admin-deadline-type"
                className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
              >
                Deadline Type
              </label>
              <select
                id="admin-deadline-type"
                value={deadlineType}
                onChange={(e) =>
                  setDeadlineType(e.target.value as "rolling" | "fixed")
                }
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
              >
                <option value="rolling">Open year-round</option>
                <option value="fixed">Fixed Date</option>
              </select>
            </div>
            {deadlineType === "fixed" ? (
              <div>
                <label
                  htmlFor="admin-deadline-date"
                  className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Deadline Date *
                </label>
                <input
                  id="admin-deadline-date"
                  type="date"
                  required
                  value={deadlineDate}
                  onChange={(e) => setDeadlineDate(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="admin-deadline-label"
                  className="block text-[0.8125rem] font-medium text-[var(--color-text-secondary)]"
                >
                  Deadline Label
                </label>
                <input
                  id="admin-deadline-label"
                  type="text"
                  value={deadlineLabel}
                  onChange={(e) => setDeadlineLabel(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.875rem] text-[var(--color-text-heading)]"
                />
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="admin-youtube"
              className="block text-[0.8125rem] font-medium text-[var(--color-text-secondary)]"
            >
              YouTube How-to-Apply Video URL (optional)
            </label>
            <input
              id="admin-youtube"
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3.5 text-[0.875rem] text-[var(--color-text-heading)]"
            />
          </div>
        </div>

        {/* 2. Card Cover Illustration / Custom Image Upload */}
        <div className="space-y-3 rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-base)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[0.875rem] font-semibold text-[var(--color-text-heading)]">
                Scheme Card Image / Illustration
              </h3>
              <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
                Upload a custom image (PNG/JPG/WEBP/SVG) or pick a minimalist SVG illustration.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={handleImageFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="schemio-btn inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3.5 text-[0.75rem] font-semibold text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {uploadedFileName
                    ? `Uploaded: ${uploadedFileName}`
                    : "Upload Card Image"}
                </span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
              <div className="aspect-[16/9] w-full overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverImageUrl}
                  alt="Selected scheme card preview"
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="px-2.5 py-1.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                Live card preview
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {ILLUSTRATION_PRESETS.slice(0, 8).map((preset) => {
                const selected = coverImageUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setCoverImageUrl(preset.url);
                      setUploadedFileName(null);
                    }}
                    className={`group overflow-hidden rounded-xl border text-start transition-colors cursor-pointer ${
                      selected
                        ? "border-[var(--color-accent-solid)] ring-2 ring-[var(--color-accent-solid)]/30"
                        : "border-[var(--color-border-subtle)] hover:border-[var(--color-border-strong)]"
                    }`}
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[var(--color-bg-elevated)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="truncate px-2 py-1 text-[0.6875rem] font-medium text-[var(--color-text-heading)]">
                      {preset.label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Category Tags */}
        <div className="space-y-2">
          <p className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
            Dashboard Filter Tags
          </p>
          <div className="flex flex-wrap gap-1.5">
            {TAG_OPTIONS.map((tag) => {
              const active = selectedTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    toggleItem(selectedTags, setSelectedTags, tag.id)
                  }
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[0.75rem] font-medium transition-colors ${
                    active
                      ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] text-[var(--color-text-secondary)]"
                  }`}
                >
                  {active && <Check className="h-3 w-3" aria-hidden="true" />}
                  <span>{tag.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Eligibility Criteria (Deterministic Rule Engine Inputs) */}
        <div className="space-y-4 rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-base)] p-4">
          <div>
            <h3 className="text-[0.875rem] font-semibold text-[var(--color-text-heading)]">
              Eligibility Criteria (Evaluated Automatically for Every Citizen)
            </h3>
            <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
              Leave any criterion blank if it does not restrict eligibility.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="elig-state"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Eligible State
              </label>
              <input
                id="elig-state"
                type="text"
                value={eligState}
                onChange={(e) => setEligState(e.target.value)}
                placeholder="e.g. Maharashtra (blank = all)"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              />
            </div>

            <div>
              <label
                htmlFor="elig-income"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Max Annual Income (₹)
              </label>
              <input
                id="elig-income"
                type="number"
                min={0}
                value={maxIncome}
                onChange={(e) => setMaxIncome(e.target.value)}
                placeholder="e.g. 800000"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              />
            </div>

            <div>
              <label
                htmlFor="elig-gender"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Gender Requirement
              </label>
              <select
                id="elig-gender"
                value={gender}
                onChange={(e) =>
                  setGender(e.target.value as "any" | "female" | "male")
                }
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              >
                <option value="any">Any gender</option>
                <option value="female">Female only</option>
                <option value="male">Male only</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="elig-min-age"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Minimum Age
              </label>
              <input
                id="elig-min-age"
                type="number"
                min={0}
                max={120}
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                placeholder="Optional"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              />
            </div>

            <div>
              <label
                htmlFor="elig-max-age"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Maximum Age
              </label>
              <input
                id="elig-max-age"
                type="number"
                min={0}
                max={120}
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                placeholder="Optional"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              />
            </div>

            <div>
              <label
                htmlFor="elig-pwd"
                className="block text-[0.75rem] font-medium text-[var(--color-text-secondary)]"
              >
                Min Disability % (optional)
              </label>
              <input
                id="elig-pwd"
                type="number"
                min={0}
                max={100}
                value={minDisabilityPct}
                onChange={(e) => setMinDisabilityPct(e.target.value)}
                placeholder="e.g. 40"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-heading)]"
              />
            </div>
          </div>

          {/* Occupations */}
          <div>
            <p className="text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
              Target Occupations (leave all unchecked for any occupation)
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {OCCUPATION_OPTIONS.map((occ) => {
                const active = eligOccupations.includes(occ.id);
                return (
                  <button
                    key={occ.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      toggleItem(eligOccupations, setEligOccupations, occ.id)
                    }
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[0.75rem] font-medium ${
                      active
                        ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {occ.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Categories */}
          <div>
            <p className="text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
              Eligible Social Categories (optional)
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => {
                const active = eligCategories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      toggleItem(eligCategories, setEligCategories, cat.id)
                    }
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[0.75rem] font-medium ${
                      active
                        ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-[0.8125rem] text-[var(--color-text-heading)]">
            <input
              type="checkbox"
              checked={bplOnly}
              onChange={(e) => setBplOnly(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-accent-solid)]"
            />
            <span>Restrict to BPL card holders only</span>
          </label>
        </div>

        {/* 5. Required Documents */}
        <div className="space-y-2">
          <p className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
            Required Documents *
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DOC_LIST.map((doc) => {
              const active = selectedDocs.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    toggleItem(selectedDocs, setSelectedDocs, doc.id)
                  }
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[0.75rem] font-medium ${
                    active
                      ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] text-[var(--color-text-secondary)]"
                  }`}
                >
                  {active && <Check className="h-3 w-3" aria-hidden="true" />}
                  <span>{doc.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6. Steps to Apply */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
              Step-by-Step Application Instructions
            </p>
            <button
              type="button"
              onClick={() =>
                setSteps((prev) => [
                  ...prev,
                  { title: "", description: "", mode: "online" },
                ])
              }
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add step</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {steps.map((step, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-base)] p-3 sm:grid-cols-[1fr_130px_auto]"
              >
                <div className="space-y-2">
                  <input
                    type="text"
                    value={step.title}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, title: e.target.value } : s
                        )
                      )
                    }
                    placeholder={`Step ${idx + 1} title`}
                    className="h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  />
                  <input
                    type="text"
                    value={step.description}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, description: e.target.value } : s
                        )
                      )
                    }
                    placeholder="Clear instructions for citizens..."
                    className="h-9 w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 text-[0.8125rem] text-[var(--color-text-primary)]"
                  />
                </div>
                <select
                  value={step.mode}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) =>
                        i === idx
                          ? {
                              ...s,
                              mode: e.target.value as
                                | "online"
                                | "hybrid"
                                | "in_person",
                            }
                          : s
                      )
                    )
                  }
                  className="h-9 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2.5 text-[0.8125rem] text-[var(--color-text-heading)]"
                >
                  <option value="online">Online</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="in_person">In-person</option>
                </select>
                <button
                  type="button"
                  disabled={steps.length <= 1}
                  onClick={() =>
                    setSteps((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label={`Remove step ${idx + 1}`}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-error)] disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 7. Inline Error / Success Feedback right beside Submit (zero scrolling needed) */}
        <div className="space-y-3 border-t border-[var(--color-border-hairline)] pt-4">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-4 py-3 text-[0.875rem] font-medium text-[var(--color-text-error)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex cursor-pointer items-center gap-2.5 text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
              <input
                type="checkbox"
                checked={notifyEligibleUsers}
                onChange={(e) => setNotifyEligibleUsers(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-accent-solid)]"
              />
              <BellRing
                className="h-4 w-4 text-[var(--color-accent-solid)]"
                aria-hidden="true"
              />
              <span>
                Automatically notify all eligible citizens via SMS / WhatsApp
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="schemio-btn inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-6 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] shadow-[var(--shadow-dash-surface)] transition-transform duration-150 active:scale-[0.97] hover:opacity-95 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Publishing & notifying eligible users...</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Publish Scholarship & Notify Eligible Users</span>
                </>
              )}
            </button>
          </div>

          <AnimatePresence>
            {success && (
              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                role="status"
                className="rounded-2xl border border-[var(--color-badge-eligible-text)]/30 bg-[var(--color-badge-eligible-bg)] p-4 text-[0.875rem] text-[var(--color-badge-eligible-text)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        Published &ldquo;{success.name}&rdquo; — live on all dashboards
                      </p>
                      <p className="mt-0.5 text-[0.8125rem] opacity-90">
                        Evaluated {success.subscribersEvaluated} profile
                        {success.subscribersEvaluated === 1 ? "" : "s"} ·{" "}
                        {success.eligibleMatched} eligible matched ·{" "}
                        {success.sentCount} alert
                        {success.sentCount === 1 ? "" : "s"} dispatched
                        {success.failedCount > 0
                          ? ` (${success.failedCount} provider warning)`
                          : ""}
                        .
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/schemes/${encodeURIComponent(success.slug)}`}
                      className="schemio-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)] px-3.5 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
                    >
                      <span>View page</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    {onViewAllSchemes && (
                      <button
                        type="button"
                        onClick={onViewAllSchemes}
                        className="schemio-btn inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-badge-eligible-text)]/30 bg-[var(--color-bg-elevated)] px-3.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>All schemes</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </form>

      {/* Sonner-inspired Floating Viewport Toast (visible immediately at any scroll position) */}
      <AnimatePresence>
        {toastOpen && success && (
          <motion.div
            key={success.slug}
            role="status"
            aria-live="polite"
            initial={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, y: 16, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.97, transition: { duration: 0.16 } }
            }
            transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
            className="fixed bottom-5 end-5 z-50 w-[min(420px,calc(100vw-2rem))] rounded-[20px] border border-[var(--color-badge-eligible-text)]/30 bg-[var(--color-bg-elevated)] p-4 shadow-[0_12px_36px_-8px_rgba(20,30,15,0.28),0_2px_8px_rgba(20,30,15,0.1)]"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--color-badge-eligible-bg)] text-[var(--color-badge-eligible-text)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.875rem] font-semibold text-[var(--color-text-heading)]">
                  Scholarship published!
                </p>
                <p className="mt-0.5 text-[0.8125rem] leading-snug text-[var(--color-text-secondary)]">
                  <strong className="font-medium text-[var(--color-text-heading)]">
                    {success.name}
                  </strong>{" "}
                  is now live on all dashboards ({success.eligibleMatched} eligible
                  matched, {success.sentCount} notified).
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/schemes/${encodeURIComponent(success.slug)}`}
                    className="schemio-btn inline-flex min-h-8 items-center gap-1 rounded-full bg-[var(--color-accent-solid)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
                  >
                    <span>Open page</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                  {onViewAllSchemes && (
                    <button
                      type="button"
                      onClick={() => {
                        setToastOpen(false);
                        onViewAllSchemes();
                      }}
                      className="schemio-btn inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
                    >
                      <span>See on Dashboard</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setToastOpen(false)}
                aria-label="Dismiss notification"
                className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
