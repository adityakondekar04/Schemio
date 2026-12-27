"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Loader2,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  PersonalizedSelect,
  type SelectOption,
} from "@/components/PersonalizedSelect";
import { SchemioLogo } from "@/components/SchemioLogo";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import {
  computeProfileCompleteness,
  DEFAULT_PROFILE,
  type AccountRole,
  type AreaOption,
  type CategoryOption,
  type DashboardProfile,
  type DisabilityTier,
  type DisabilityTypeOption,
  type GenderOption,
  type IncomeBand,
  type OccupationOption,
  type PreferredLang,
  type ProfileAccountInfo,
  type SalariedSectorOption,
} from "@/lib/types/profile";

const STATE_OPTIONS: SelectOption[] = [
  "Maharashtra",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi (NCT)",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
].map((s) => ({ value: s, label: s }));

const OCCUPATION_OPTIONS: SelectOption[] = [
  { value: "student", label: "Student" },
  { value: "farmer", label: "Farmer" },
  { value: "salaried", label: "Salaried" },
  { value: "self_employed", label: "Self-employed" },
  { value: "homemaker", label: "Homemaker" },
  { value: "unemployed", label: "Unemployed" },
  { value: "retired", label: "Retired" },
];

const CATEGORY_OPTIONS: SelectOption[] = [
  { value: "general", label: "General" },
  { value: "obc", label: "OBC" },
  { value: "sc", label: "SC" },
  { value: "st", label: "ST" },
  { value: "ews", label: "EWS" },
  { value: "nt_vjnt", label: "NT / VJNT" },
];

const INCOME_OPTIONS: SelectOption[] = [
  { value: "under_1l", label: "Under ₹1 lakh" },
  { value: "1l_2_5l", label: "₹1L – ₹2.5L" },
  { value: "2_5l_5l", label: "₹2.5L – ₹5L" },
  { value: "5l_8l", label: "₹5L – ₹8L" },
  { value: "above_8l", label: "Above ₹8 lakh" },
];

const DISABILITY_TYPE_OPTIONS: SelectOption[] = [
  { value: "locomotor", label: "Locomotor" },
  { value: "visual", label: "Visual" },
  { value: "hearing", label: "Hearing" },
  { value: "intellectual", label: "Intellectual" },
  { value: "multiple", label: "Multiple disabilities" },
  { value: "other", label: "Other" },
];

const DOCUMENT_FIELDS: {
  key: keyof Pick<
    DashboardProfile,
    | "hasAadhaar"
    | "hasAadhaarBankSeeded"
    | "hasUdidCard"
    | "hasDisabilityCertificate"
    | "hasIncomeCertificate"
    | "hasDomicileCertificate"
    | "hasRationCard"
    | "hasCasteCertificate"
  >;
  label: string;
  hint: string;
}[] = [
  { key: "hasAadhaar", label: "Aadhaar card", hint: "Primary identity proof" },
  {
    key: "hasAadhaarBankSeeded",
    label: "Aadhaar–bank seeded",
    hint: "NPCI mapper enabled for DBT",
  },
  { key: "hasUdidCard", label: "UDID card", hint: "Unique Disability ID" },
  {
    key: "hasDisabilityCertificate",
    label: "Disability certificate",
    hint: "Government hospital issued",
  },
  {
    key: "hasIncomeCertificate",
    label: "Income certificate",
    hint: "Current year tahsildar copy",
  },
  {
    key: "hasDomicileCertificate",
    label: "Domicile certificate",
    hint: "State residence proof",
  },
  { key: "hasRationCard", label: "Ration card", hint: "Household card" },
  { key: "hasCasteCertificate", label: "Caste certificate", hint: "If applicable" },
];

const EXCLUSION_FIELDS: {
  key: keyof Pick<
    DashboardProfile,
    | "ownsFourWheeler"
    | "isIncomeTaxPayer"
    | "hasGovtEmployeeInFamily"
    | "receivingOtherStatePension"
  >;
  label: string;
  hint: string;
}[] = [
  {
    key: "ownsFourWheeler",
    label: "Owns a four-wheeler",
    hint: "Non-agricultural car or jeep in the household",
  },
  {
    key: "isIncomeTaxPayer",
    label: "Income tax payer",
    hint: "Any family member filed ITR in the last year",
  },
  {
    key: "hasGovtEmployeeInFamily",
    label: "Government employee in family",
    hint: "Permanent central or state government staff",
  },
  {
    key: "receivingOtherStatePension",
    label: "Receiving another state pension",
    hint: "Prevents duplicate pension enrollment",
  },
];

const NULLABLE_KEYS: (keyof DashboardProfile)[] = [
  "phone",
  "age",
  "gender",
  "state",
  "area",
  "category",
  "occupation",
  "salariedSector",
  "income",
  "annualIncomeInr",
  "isBpl",
  "ownsAgriculturalLand",
  "landHectares",
  "hasDisability",
  "disabilityTier",
  "disabilityPercentage",
  "disabilityType",
  "ownsFourWheeler",
  "isIncomeTaxPayer",
  "hasGovtEmployeeInFamily",
  "receivingOtherStatePension",
  "monthsSinceLastAidReceived",
  "hasAadhaar",
  "hasAadhaarBankSeeded",
  "hasUdidCard",
  "hasDisabilityCertificate",
  "hasIncomeCertificate",
  "hasDomicileCertificate",
  "hasRationCard",
  "hasCasteCertificate",
];

function normalizeServerProfile(
  rawProfile: Record<string, unknown> | undefined,
  userName: string | undefined,
  preferences: { language?: string; role?: string } | undefined
): DashboardProfile {
  const p = rawProfile ?? {};
  const language: PreferredLang =
    preferences?.language === "hi" || preferences?.language === "mr"
      ? preferences.language
      : p.language === "hi" || p.language === "mr"
        ? p.language
        : "en";
  const role: AccountRole =
    preferences?.role === "caregiver" || p.role === "caregiver"
      ? "caregiver"
      : "self";

  const asBool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const asNum = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  const asStr = <T extends string>(v: unknown) =>
    typeof v === "string" && v.trim() ? (v.trim() as T) : undefined;

  return {
    name:
      typeof p.name === "string" && p.name.trim()
        ? p.name.trim()
        : userName?.trim() || DEFAULT_PROFILE.name,
    phone: asStr<string>(p.phone),
    language,
    role,
    age: asNum(p.age),
    gender: asStr<GenderOption>(p.gender),
    state: asStr<string>(p.state),
    area: asStr<AreaOption>(p.area),
    category: asStr<CategoryOption>(p.category),
    occupation: asStr<OccupationOption>(p.occupation),
    salariedSector: asStr<SalariedSectorOption>(p.salariedSector),
    income: asStr<IncomeBand>(p.income),
    annualIncomeInr: asNum(p.annualIncomeInr),
    isBpl: asBool(p.isBpl),
    ownsAgriculturalLand: asBool(p.ownsAgriculturalLand),
    landHectares: asNum(p.landHectares),
    hasDisability: asBool(p.hasDisability),
    disabilityTier: asStr<DisabilityTier>(p.disabilityTier),
    disabilityPercentage: asNum(p.disabilityPercentage),
    disabilityType: asStr<DisabilityTypeOption>(p.disabilityType),
    ownsFourWheeler: asBool(p.ownsFourWheeler),
    isIncomeTaxPayer: asBool(p.isIncomeTaxPayer),
    hasGovtEmployeeInFamily: asBool(p.hasGovtEmployeeInFamily),
    receivingOtherStatePension: asBool(p.receivingOtherStatePension),
    monthsSinceLastAidReceived: asNum(p.monthsSinceLastAidReceived),
    hasAadhaar: asBool(p.hasAadhaar),
    hasAadhaarBankSeeded: asBool(p.hasAadhaarBankSeeded),
    hasUdidCard: asBool(p.hasUdidCard),
    hasDisabilityCertificate: asBool(p.hasDisabilityCertificate),
    hasIncomeCertificate: asBool(p.hasIncomeCertificate),
    hasDomicileCertificate: asBool(p.hasDomicileCertificate),
    hasRationCard: asBool(p.hasRationCard),
    hasCasteCertificate: asBool(p.hasCasteCertificate),
  };
}

function buildDiffPatch(
  base: DashboardProfile,
  draft: DashboardProfile
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (draft.name.trim() && draft.name.trim() !== base.name) {
    patch.name = draft.name.trim();
  }
  if (draft.language !== base.language) patch.language = draft.language;
  if (draft.role !== base.role) patch.role = draft.role;

  for (const key of NULLABLE_KEYS) {
    if (draft[key] !== base[key]) {
      patch[key] = draft[key] === undefined ? null : draft[key];
    }
  }
  return patch;
}

function formatMonthYear(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
  }).format(date);
}

function SegmentedControl<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="inline-flex flex-wrap gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)] p-1"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`schemio-btn min-h-9 cursor-pointer rounded-full px-3.5 text-[0.8125rem] font-medium transition-colors ${
              active
                ? "bg-[var(--color-bg-surface)] text-[var(--color-text-heading)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function TriSwitch({
  checked,
  label,
  hint,
  onToggle,
}: {
  checked: boolean | undefined;
  label: string;
  hint: string;
  onToggle: (next: boolean) => void;
}) {
  const isOn = checked === true;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={() => onToggle(!isOn)}
      className="schemio-btn group flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-solid)]"
    >
      <span className="min-w-0 space-y-0.5">
        <span className="block text-[0.875rem] font-medium text-[var(--color-text-heading)]">
          {label}
        </span>
        <span className="block text-[0.75rem] leading-[1.4] text-[var(--color-text-secondary)]">
          {hint}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-transparent transition-colors ${
          isOn
            ? "bg-[var(--color-accent-solid)]"
            : "bg-[var(--color-border-default)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-[var(--color-bg-base)] shadow-sm transition-transform ${
            isOn ? "translate-x-[19px]" : "translate-x-[3px]"
          }`}
        />
      </span>
    </button>
  );
}

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid grid-cols-1 gap-6 border-t border-[var(--color-border-subtle)] py-9 md:grid-cols-[220px_minmax(0,1fr)] md:gap-12"
    >
      <div className="space-y-1.5">
        <h2
          id={id}
          className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-[var(--color-text-heading)]"
        >
          {title}
        </h2>
        <p className="max-w-[30ch] text-[0.8125rem] leading-[1.55] text-[var(--color-text-secondary)]">
          {description}
        </p>
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

export function ProfileWorkspace() {
  const router = useRouter();
  const [savedProfile, setSavedProfile] =
    useState<DashboardProfile>(DEFAULT_PROFILE);
  const [draft, setDraft] = useState<DashboardProfile>(DEFAULT_PROFILE);
  const [account, setAccount] = useState<ProfileAccountInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error" | "conflict"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const versionRef = useRef<number | undefined>(undefined);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "GET",
        cache: "no-store",
      });
      if (res.status === 401) {
        router.replace("/signin?next=/profile");
        return;
      }
      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              user?: { name?: string; email?: string };
              account?: ProfileAccountInfo;
              profile?: Record<string, unknown>;
              preferences?: { language?: string; role?: string };
              version?: number;
            };
          }
        | null;

      if (!res.ok || !json?.ok) {
        throw new Error("Could not load your profile.");
      }

      versionRef.current = json.data.version;
      const normalized = normalizeServerProfile(
        json.data.profile,
        json.data.user?.name,
        json.data.preferences
      );
      setSavedProfile(normalized);
      setDraft(normalized);
      setAccount(
        json.data.account ?? {
          email: json.data.user?.email ?? "",
          hasPassword: true,
          googleLinked: false,
        }
      );
    } catch {
      setLoadError("Could not load your saved profile. Check your connection and retry.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void fetchProfile();

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, [fetchProfile]);

  const diffPatch = useMemo(
    () => buildDiffPatch(savedProfile, draft),
    [savedProfile, draft]
  );
  const isDirty = Object.keys(diffPatch).length > 0;
  const completeness = useMemo(() => computeProfileCompleteness(draft), [draft]);

  const setField = <K extends keyof DashboardProfile>(
    key: K,
    value: DashboardProfile[K]
  ) => {
    setDraft((prev) => {
      const next: DashboardProfile = { ...prev, [key]: value };
      if (key === "hasDisability" && value !== true) {
        next.disabilityTier = undefined;
        next.disabilityPercentage = undefined;
        next.disabilityType = undefined;
      }
      if (key === "ownsAgriculturalLand" && value !== true) {
        next.landHectares = undefined;
      }
      if (key === "occupation" && value !== "salaried") {
        next.salariedSector = undefined;
      }
      return next;
    });
    if (saveState === "saved" || saveState === "error") {
      setSaveState("idle");
      setSaveError(null);
    }
  };

  const handleDiscard = () => {
    setDraft(savedProfile);
    setSaveState("idle");
    setSaveError(null);
    setAnnouncement("Changes discarded.");
  };

  const handleSave = async () => {
    if (!isDirty || saveState === "saving") return;
    setSaveState("saving");
    setSaveError(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...diffPatch,
          ...(versionRef.current !== undefined
            ? { expectedVersion: versionRef.current }
            : {}),
        }),
      });

      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              profile?: Record<string, unknown>;
              preferences?: { language?: string; role?: string };
              version?: number;
            };
          }
        | {
            ok: false;
            error?: {
              code?: string;
              message?: string;
              details?: {
                profile?: Record<string, unknown>;
                preferences?: { language?: string; role?: string };
                version?: number;
              };
            };
          }
        | null;

      if (res.status === 409 && json && !json.ok && json.error?.details) {
        const d = json.error.details;
        versionRef.current = d.version;
        const latest = normalizeServerProfile(
          d.profile,
          savedProfile.name,
          d.preferences
        );
        setSavedProfile(latest);
        setDraft(latest);
        setSaveState("conflict");
        setSaveError(
          "Updated in another tab. Reloaded the latest saved profile."
        );
        setAnnouncement("Profile reloaded after conflict.");
        return;
      }

      if (!res.ok || !json || !json.ok) {
        throw new Error(
          (json && !json.ok && json.error?.message) ||
            "Could not save changes. Please retry."
        );
      }

      versionRef.current = json.data.version;
      const synced = normalizeServerProfile(
        json.data.profile,
        draft.name,
        json.data.preferences
      );
      setSavedProfile(synced);
      setDraft(synced);
      setAccount((prev) =>
        prev
          ? {
              ...prev,
              phoneE164: synced.phone ?? null,
              needsPhone: !synced.phone,
            }
          : prev
      );

      try {
        window.localStorage.setItem("schemio-lang", synced.language);
        window.localStorage.setItem(
          "schemio-caregiver-mode",
          String(synced.role === "caregiver")
        );
        document.documentElement.lang = synced.language;
      } catch {
        // Ignore storage errors
      }

      setSaveState("saved");
      setAnnouncement("Profile saved.");
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => {
        setSaveState((curr) => (curr === "saved" ? "idle" : curr));
      }, 2800);
    } catch (err) {
      setSaveState("error");
      setSaveError(
        err instanceof Error
          ? err.message
          : "Could not save changes. Check your connection and retry."
      );
      setAnnouncement("Failed to save profile.");
    }
  };

  const handleThemeToggle = () => {
    toggleThemeWithTransition(
      isDarkRendered,
      systemDark,
      activeTransitionRef,
      (nextPref, target) => {
        setThemePref(nextPref);
        setAnnouncement(
          target === "dark" ? "Switched to night mode" : "Switched to day mode"
        );
      }
    );
  };

  const initials = (draft.name.trim()[0] ?? "S").toUpperCase();
  const memberSince = formatMonthYear(account?.createdAt);
  const authLabel = account?.googleLinked
    ? account.hasPassword
      ? "Google & email"
      : "Google account"
    : "Email & password";

  return (
    <div className="min-h-[100dvh] bg-[var(--color-bg-base)] text-[var(--color-text-primary)]">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Quiet Editorial Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-base)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[820px] items-center justify-between gap-3 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard"
              className="schemio-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <span
              aria-hidden="true"
              className="h-4 w-px bg-[var(--color-border-default)]"
            />
            <Link
              href="/"
              className="inline-flex min-h-9 shrink-0 items-center gap-2 text-[var(--color-text-heading)] no-underline"
            >
              <SchemioLogo className="h-5 w-5 shrink-0" />
              <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">
                Profile
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/copilot"
              className="schemio-btn inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.75rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Co-Pilot</span>
            </Link>
            <button
              type="button"
              onClick={handleThemeToggle}
              aria-label={
                isDarkRendered ? "Switch to day mode" : "Switch to night mode"
              }
              className="schemio-btn grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              {isDarkRendered ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[820px] px-5 pb-32 pt-10 sm:px-8 sm:pt-12"
      >
        {isLoading ? (
          <div className="space-y-8" aria-label="Loading profile">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 animate-pulse rounded-full bg-[var(--color-bg-surface-muted)]" />
              <div className="space-y-2">
                <div className="h-5 w-44 animate-pulse rounded-md bg-[var(--color-bg-surface-muted)]" />
                <div className="h-4 w-56 animate-pulse rounded-md bg-[var(--color-bg-surface-muted)]" />
              </div>
            </div>
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-36 animate-pulse border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface-muted)]/40"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-6">
            <p className="inline-flex items-center gap-2 text-[0.9375rem] font-medium text-[var(--color-text-error)]">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </p>
            <button
              type="button"
              onClick={() => void fetchProfile()}
              className="schemio-btn inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
            noValidate
          >
            {/* Calm Identity Header + Understated Completeness Hairline */}
            <div className="flex flex-col gap-6 pb-9 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <div
                  aria-hidden="true"
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface-muted)] text-[1.125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  {initials}
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h1 className="truncate text-[1.5rem] font-semibold tracking-[-0.025em] text-[var(--color-text-heading)]">
                    {draft.name || "Your profile"}
                  </h1>
                  <p className="truncate text-[0.875rem] text-[var(--color-text-secondary)]">
                    {account?.email}
                    {memberSince ? ` · Joined ${memberSince}` : ""}
                  </p>
                  <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
                    Signed in via {authLabel}
                  </p>
                </div>
              </div>

              <div className="w-full max-w-[200px] shrink-0 space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-[0.75rem]">
                  <span className="font-medium text-[var(--color-text-secondary)]">
                    Core details
                  </span>
                  <span className="font-semibold tabular-nums text-[var(--color-text-heading)]">
                    {completeness.filled} / {completeness.total}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={completeness.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Profile completeness"
                  className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]"
                >
                  <div
                    className="h-full rounded-full bg-[var(--color-accent-solid)] transition-[width] duration-300"
                    style={{ width: `${completeness.percent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Missing Mobile Number Prompt (for initial & Google OAuth users) */}
            {!draft.phone && !account?.phoneE164 && (
              <div
                role="region"
                aria-label="Mobile number needed"
                className="mb-8 flex flex-col gap-3 rounded-2xl border border-[var(--color-badge-warn-text)]/35 bg-[var(--color-badge-warn-bg)] px-4 py-3.5 text-[0.875rem] text-[var(--color-badge-warn-text)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Add your mobile number to complete your profile
                  </p>
                  <p className="text-[0.8125rem] opacity-90">
                    Your account does not have a mobile number yet. Add it below
                    to receive verified SMS &amp; scheme alerts.
                  </p>
                </div>
                <a
                  href="#profile-phone"
                  className="schemio-btn inline-flex min-h-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-solid)] px-4 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
                >
                  Add mobile number
                </a>
              </div>
            )}

            {/* 1. Account & Preferences */}
            <SettingsSection
              id="section-account"
              title="Account"
              description="Your display name, mobile number for SMS alerts, and default language."
            >
              <div className="max-w-[420px] space-y-1.5">
                <label
                  htmlFor="profile-name"
                  className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                >
                  Full name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  autoComplete="name"
                  value={draft.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Your name"
                  className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.9375rem] text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                />
              </div>

              <div className="max-w-[420px] space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="profile-phone"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Mobile number
                  </label>
                  {!draft.phone && (
                    <span className="text-[0.75rem] font-medium text-[var(--color-badge-warn-text)]">
                      Recommended for SMS alerts
                    </span>
                  )}
                </div>
                <input
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={draft.phone ?? ""}
                  onChange={(e) =>
                    setField("phone", e.target.value || undefined)
                  }
                  placeholder="+91 98765 43210"
                  className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                />
                <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
                  Saved in E.164 format (e.g. +91 98765 43210) and pre-filled on
                  the alerts page.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                  Language
                </p>
                <SegmentedControl<PreferredLang>
                  name="Preferred language"
                  value={draft.language}
                  onChange={(v) => setField("language", v)}
                  options={[
                    { value: "en", label: "English" },
                    { value: "hi", label: "हिंदी" },
                    { value: "mr", label: "मराठी" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                  Checking schemes for
                </p>
                <SegmentedControl<AccountRole>
                  name="Account role"
                  value={draft.role}
                  onChange={(v) => setField("role", v)}
                  options={[
                    { value: "self", label: "Myself" },
                    { value: "caregiver", label: "Family member" },
                  ]}
                />
              </div>
            </SettingsSection>

            {/* 2. Demographics */}
            <SettingsSection
              id="section-demographics"
              title="Demographics"
              description="Used to filter central and state eligibility rules automatically."
            >
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-[120px_minmax(0,1fr)]">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-age"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Age
                  </label>
                  <input
                    id="profile-age"
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={draft.age ?? ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setField(
                        "age",
                        digits ? Math.min(120, Number(digits)) : undefined
                      );
                    }}
                    placeholder="28"
                    className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                    Gender
                  </p>
                  <SegmentedControl<GenderOption>
                    name="Gender"
                    value={draft.gender}
                    onChange={(v) => setField("gender", v)}
                    options={[
                      { value: "female", label: "Female" },
                      { value: "male", label: "Male" },
                      { value: "other", label: "Other" },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span
                    id="profile-state-label"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    State / UT
                  </span>
                  <PersonalizedSelect
                    id="profile-state"
                    name="state"
                    labelId="profile-state-label"
                    value={draft.state ?? ""}
                    onChange={(v) => setField("state", v || undefined)}
                    options={STATE_OPTIONS}
                    placeholder="Select state"
                    searchable
                    searchPlaceholder="Search state…"
                  />
                </div>

                <div className="space-y-1.5">
                  <span
                    id="profile-category-label"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Category
                  </span>
                  <PersonalizedSelect
                    id="profile-category"
                    name="category"
                    labelId="profile-category-label"
                    value={draft.category ?? ""}
                    onChange={(v) =>
                      setField(
                        "category",
                        (v || undefined) as CategoryOption | undefined
                      )
                    }
                    options={CATEGORY_OPTIONS}
                    placeholder="Select category"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                  Residence area
                </p>
                <SegmentedControl<AreaOption>
                  name="Residence area"
                  value={draft.area}
                  onChange={(v) => setField("area", v)}
                  options={[
                    { value: "urban", label: "Urban" },
                    { value: "rural", label: "Rural" },
                  ]}
                />
              </div>
            </SettingsSection>

            {/* 3. Income & Work */}
            <SettingsSection
              id="section-income"
              title="Income & work"
              description="Adding an exact annual income avoids follow-up questions on borderline caps."
            >
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span
                    id="profile-occupation-label"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Occupation
                  </span>
                  <PersonalizedSelect
                    id="profile-occupation"
                    name="occupation"
                    labelId="profile-occupation-label"
                    value={draft.occupation ?? ""}
                    onChange={(v) =>
                      setField(
                        "occupation",
                        (v || undefined) as OccupationOption | undefined
                      )
                    }
                    options={OCCUPATION_OPTIONS}
                    placeholder="Select occupation"
                  />
                </div>

                <div className="space-y-1.5">
                  <span
                    id="profile-income-band-label"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Annual income range
                  </span>
                  <PersonalizedSelect
                    id="profile-income-band"
                    name="income"
                    labelId="profile-income-band-label"
                    value={draft.income ?? ""}
                    onChange={(v) =>
                      setField(
                        "income",
                        (v || undefined) as IncomeBand | undefined
                      )
                    }
                    options={INCOME_OPTIONS}
                    placeholder="Select range"
                  />
                </div>
              </div>

              {draft.occupation === "salaried" && (
                <div className="space-y-1.5">
                  <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                    Employment sector
                  </p>
                  <SegmentedControl<SalariedSectorOption>
                    name="Employment sector"
                    value={draft.salariedSector}
                    onChange={(v) => setField("salariedSector", v)}
                    options={[
                      { value: "salaried_private", label: "Private" },
                      { value: "salaried_govt", label: "Government" },
                    ]}
                  />
                </div>
              )}

              <div className="max-w-[280px] space-y-1.5">
                <label
                  htmlFor="profile-income-exact"
                  className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                >
                  Exact annual family income{" "}
                  <span className="font-normal text-[var(--color-text-secondary)]">
                    (optional)
                  </span>
                </label>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 text-[0.9375rem] text-[var(--color-text-secondary)]"
                  >
                    ₹
                  </span>
                  <input
                    id="profile-income-exact"
                    type="text"
                    inputMode="numeric"
                    value={draft.annualIncomeInr ?? ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setField(
                        "annualIncomeInr",
                        digits ? Number(digits) : undefined
                      );
                    }}
                    placeholder="180000"
                    className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] pe-3 ps-7 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)]">
                <TriSwitch
                  checked={draft.isBpl}
                  label="BPL card holder"
                  hint="Below Poverty Line household classification"
                  onToggle={(next) => setField("isBpl", next)}
                />
                <TriSwitch
                  checked={draft.ownsAgriculturalLand}
                  label="Owns agricultural land"
                  hint="Required for farmer income-support schemes like PM-KISAN"
                  onToggle={(next) => setField("ownsAgriculturalLand", next)}
                />
              </div>

              {draft.ownsAgriculturalLand === true && (
                <div className="max-w-[200px] space-y-1.5">
                  <label
                    htmlFor="profile-land-ha"
                    className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                  >
                    Landholding size (hectares)
                  </label>
                  <input
                    id="profile-land-ha"
                    type="number"
                    min={0}
                    step="0.1"
                    value={draft.landHectares ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setField("landHectares", undefined);
                        return;
                      }
                      const n = Number(val);
                      if (Number.isFinite(n) && n >= 0) {
                        setField("landHectares", n);
                      }
                    }}
                    placeholder="1.5"
                    className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                  />
                </div>
              )}
            </SettingsSection>

            {/* 4. Disability (PwD) */}
            <SettingsSection
              id="section-pwd"
              title="Disability (PwD)"
              description="Separates 40% benchmark schemes from 80% severe-disability pensions."
            >
              <SegmentedControl<"yes" | "no">
                name="Has certified disability"
                value={
                  draft.hasDisability === undefined
                    ? undefined
                    : draft.hasDisability
                      ? "yes"
                      : "no"
                }
                onChange={(v) => setField("hasDisability", v === "yes")}
                options={[
                  { value: "no", label: "No" },
                  { value: "yes", label: "Yes, PwD" },
                ]}
              />

              {draft.hasDisability === true && (
                <div className="space-y-5 pt-1">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-[150px_minmax(0,1fr)]">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="profile-pwd-pct"
                        className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                      >
                        Exact %
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="profile-pwd-pct"
                          type="number"
                          min={0}
                          max={100}
                          value={draft.disabilityPercentage ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) {
                              setField("disabilityPercentage", undefined);
                              return;
                            }
                            const n = Math.min(100, Math.max(0, Number(val)));
                            if (Number.isFinite(n)) {
                              setField("disabilityPercentage", n);
                              setField(
                                "disabilityTier",
                                n >= 80 ? "80" : n >= 40 ? "40" : undefined
                              );
                            }
                          }}
                          placeholder="40"
                          className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] pe-7 ps-3 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute end-3 text-[0.875rem] text-[var(--color-text-secondary)]"
                        >
                          %
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span
                        id="profile-pwd-type-label"
                        className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                      >
                        Disability type
                      </span>
                      <PersonalizedSelect
                        id="profile-pwd-type"
                        name="disabilityType"
                        labelId="profile-pwd-type-label"
                        value={draft.disabilityType ?? ""}
                        onChange={(v) =>
                          setField(
                            "disabilityType",
                            (v || undefined) as DisabilityTypeOption | undefined
                          )
                        }
                        options={DISABILITY_TYPE_OPTIONS}
                        placeholder="Select type"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[0.8125rem] font-medium text-[var(--color-text-heading)]">
                      Quick tier
                    </p>
                    <SegmentedControl<DisabilityTier>
                      name="Disability tier"
                      value={draft.disabilityTier}
                      onChange={(tier) => setField("disabilityTier", tier)}
                      options={[
                        { value: "40", label: "40% – 79%" },
                        { value: "80", label: "80% or above" },
                      ]}
                    />
                  </div>
                </div>
              )}
            </SettingsSection>

            {/* 5. Household Exclusions */}
            <SettingsSection
              id="section-exclusions"
              title="Exclusions"
              description="Fine-print conditions that commonly disqualify applications early."
            >
              <div className="divide-y divide-[var(--color-border-subtle)] border-y border-[var(--color-border-subtle)]">
                {EXCLUSION_FIELDS.map((item) => (
                  <TriSwitch
                    key={item.key}
                    checked={draft[item.key]}
                    label={item.label}
                    hint={item.hint}
                    onToggle={(next) => setField(item.key, next)}
                  />
                ))}
              </div>

              <div className="max-w-[260px] space-y-1.5 pt-1">
                <label
                  htmlFor="profile-aid-months"
                  className="block text-[0.8125rem] font-medium text-[var(--color-text-heading)]"
                >
                  Months since last assistive aid{" "}
                  <span className="font-normal text-[var(--color-text-secondary)]">
                    (optional)
                  </span>
                </label>
                <input
                  id="profile-aid-months"
                  type="number"
                  min={0}
                  max={600}
                  value={draft.monthsSinceLastAidReceived ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setField("monthsSinceLastAidReceived", undefined);
                      return;
                    }
                    const n = Math.max(0, Math.round(Number(val)));
                    if (Number.isFinite(n)) {
                      setField("monthsSinceLastAidReceived", n);
                    }
                  }}
                  placeholder="36"
                  className="h-10 w-full rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-[0.9375rem] tabular-nums text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] focus:border-[var(--color-accent-solid)] focus:outline-none"
                />
                <p className="text-[0.75rem] text-[var(--color-text-secondary)]">
                  Checks the 36-month cooldown on ADIP assistive devices.
                </p>
              </div>
            </SettingsSection>

            {/* 6. Documents Ready */}
            <SettingsSection
              id="section-documents"
              title="Documents ready"
              description="Tick what you already have so action plans skip completed steps."
            >
              <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {DOCUMENT_FIELDS.map((doc) => {
                  const checked = draft[doc.key] === true;
                  return (
                    <button
                      key={doc.key}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => setField(doc.key, !checked)}
                      className="schemio-btn flex w-full cursor-pointer items-start gap-3 border-b border-[var(--color-border-subtle)] py-3.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-solid)]"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border transition-colors ${
                          checked
                            ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                            : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                      </span>
                      <span className="min-w-0 space-y-0.5">
                        <span className="block text-[0.875rem] font-medium text-[var(--color-text-heading)]">
                          {doc.label}
                        </span>
                        <span className="block text-[0.75rem] text-[var(--color-text-secondary)]">
                          {doc.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </SettingsSection>

            {/* Quiet Floating Save Bar (appears when dirty or showing status) */}
            {(isDirty || saveState !== "idle") && (
              <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-base)]/95 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
                <div className="mx-auto flex max-w-[820px] flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 text-[0.8125rem]">
                    {saveState === "error" || saveState === "conflict" ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-error)]">
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{saveError}</span>
                      </span>
                    ) : saveState === "saved" ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-badge-eligible-text)]">
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>All changes saved</span>
                      </span>
                    ) : (
                      <span className="text-[var(--color-text-secondary)]">
                        Unsaved changes · synced to Dashboard &amp; Co-Pilot
                      </span>
                    )}
                  </div>

                  {isDirty && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={saveState === "saving"}
                        onClick={handleDiscard}
                        className="schemio-btn inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--color-border-default)] px-4 text-[0.8125rem] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)] disabled:opacity-50"
                      >
                        Discard
                      </button>
                      <button
                        type="submit"
                        disabled={saveState === "saving"}
                        className="schemio-btn schemio-btn-primary inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] disabled:opacity-60"
                      >
                        {saveState === "saving" && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>Save changes</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </form>
        )}
      </main>
    </div>
  );
}
