"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  FlaskConical,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  X,
  XCircle,
} from "lucide-react";
import rawDocuments from "@/data/documents.json";
import {
  buildActionPlan,
  evaluateSchemes,
  type ActionPlan,
  type PredicateResult,
  type SchemeEvaluation,
} from "@/lib/engine";
import { profileToFacts } from "@/lib/facts/profileToFacts";
import { t, type Lang } from "@/lib/i18n";
import {
  clearSchemeCache,
  fetchActiveSchemes,
  getLocalizedSchemeName,
  mapApplicationMode,
} from "@/lib/schemes/client";
import { getSchemeMedia, getSchemeMediaAlt } from "@/lib/schemes/media";
import { DocumentsMapSchema, type DocumentsMap } from "@/lib/types/documents";
import {
  computeProfileCompleteness,
  DEFAULT_PROFILE,
  type AreaOption,
  type CategoryOption,
  type DashboardProfile,
  type DisabilityTier,
  type GenderOption,
  type IncomeBand,
  type OccupationOption,
} from "@/lib/types/profile";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { NotificationBell } from "@/components/ui/notification-bell";
import {
  ThemeSelector,
  type ThemeOption,
} from "@/components/ui/theme-selector";
import { AdminAddSchemePanel } from "./AdminAddSchemePanel";
import { PersonalizedSelect, type SelectOption } from "./PersonalizedSelect";
import { SchemioLogo } from "./SchemioLogo";

const SCHEMIO_THEMES: ThemeOption[] = [
  {
    value: "light",
    label: "Day",
    colors: {
      sidebar: "#f3f4ec",
      panel: "#fafaf5",
      border: "rgba(56, 67, 43, 0.14)",
      strong: "#38432b",
      muted: "#e7ead7",
      tile: "#ffffff",
    },
  },
  {
    value: "dark",
    label: "Night",
    colors: {
      sidebar: "#111b17",
      panel: "#0e1613",
      border: "rgba(226, 234, 218, 0.12)",
      strong: "#e6e8d5",
      muted: "#1d2d27",
      tile: "#16231e",
    },
  },
];

type NavSection = "all" | "eligible" | "saved" | "admin";
type ChipFilter =
  | "all"
  | "Central"
  | "Maharashtra"
  | "Disability"
  | "Education"
  | "Farmers"
  | "Women";
type SortMode = "match" | "online" | "alpha";

const BOOKMARKS_KEY = "schemio-saved-schemes";

const CHIP_FILTERS: { id: ChipFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Central", label: "Central" },
  { id: "Maharashtra", label: "Maharashtra" },
  { id: "Disability", label: "Disability" },
  { id: "Education", label: "Education" },
  { id: "Farmers", label: "Farmers" },
  { id: "Women", label: "Women" },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: "match", label: "Best match" },
  { value: "online", label: "Online first" },
  { value: "alpha", label: "A – Z" },
];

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

const INCOME_OPTIONS: SelectOption[] = [
  { value: "under_1l", label: "Under ₹1L" },
  { value: "1l_2_5l", label: "₹1L – ₹2.5L" },
  { value: "2_5l_5l", label: "₹2.5L – ₹5L" },
  { value: "5l_8l", label: "₹5L – ₹8L" },
  { value: "above_8l", label: "Above ₹8L" },
];

const OCCUPATION_LABELS: Record<OccupationOption, string> = {
  student: "Student",
  farmer: "Farmer",
  salaried: "Salaried",
  self_employed: "Self-employed",
  homemaker: "Homemaker",
  unemployed: "Unemployed",
  retired: "Retired",
};

type SchemeVerdictStatus = "eligible" | "needs_info" | "ineligible";
type DisplayMode = "Online" | "Hybrid" | "1 Visit";

const DOCUMENTS_MAP: DocumentsMap = DocumentsMapSchema.parse(rawDocuments);

function toVerdictStatus(verdict: SchemeEvaluation["verdict"]): SchemeVerdictStatus {
  if (verdict === "ELIGIBLE") return "eligible";
  if (verdict === "INSUFFICIENT_INFO") return "needs_info";
  return "ineligible";
}

function matchesChipFilter(scheme: SchemeRuleDocument, filter: ChipFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "Central":
      return scheme.level === "central";
    case "Maharashtra":
      return scheme.state === "Maharashtra";
    case "Disability":
      return scheme.tags.includes("pwd");
    case "Education":
      return scheme.tags.includes("student") || scheme.tags.includes("scholarship");
    case "Farmers":
      return scheme.tags.includes("farmer");
    case "Women":
      return scheme.tags.includes("women");
  }
}

function formatLevelBadge(scheme: SchemeRuleDocument): string {
  return scheme.level === "central" ? "Central" : scheme.state ?? "State";
}

function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "official portal";
  }
}

const LANG_SWITCH_OPTIONS: { code: Lang; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिं" },
  { code: "mr", label: "मरा" },
];

function StatusPill({
  status,
  lang,
}: {
  status: SchemeVerdictStatus;
  lang: Lang;
}) {
  if (status === "eligible") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--color-badge-eligible-text)]">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-[var(--color-badge-eligible-text)]"
        />
        <span>{t(lang, "verdict.eligible")}</span>
      </span>
    );
  }
  if (status === "needs_info") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--color-badge-warn-text)]">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-[var(--color-badge-warn-text)]"
        />
        <span>{t(lang, "verdict.needsInfo")}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--color-text-placeholder)]">
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-placeholder)] opacity-60"
      />
      <span>{t(lang, "verdict.ineligible")}</span>
    </span>
  );
}

const VERDICT_RANK: Record<SchemeVerdictStatus, number> = {
  eligible: 0,
  needs_info: 1,
  ineligible: 2,
};

const MODE_RANK: Record<DisplayMode, number> = {
  Online: 0,
  Hybrid: 1,
  "1 Visit": 2,
};

export function DashboardWorkspace() {
  const router = useRouter();
  const reduced = !!useReducedMotion();
  const [profile, setProfile] = useState<DashboardProfile>(DEFAULT_PROFILE);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [liveSchemes, setLiveSchemes] = useState<SchemeRuleDocument[]>([]);
  const [isSchemesLoading, setIsSchemesLoading] = useState(true);
  const [schemesError, setSchemesError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const profileVersionRef = useRef<number | undefined>(undefined);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const pendingPatchRef = useRef<Record<string, unknown>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [navSection, setNavSection] = useState<NavSection>("all");
  const [chipFilter, setChipFilter] = useState<ChipFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("match");
  const [selectedScheme, setSelectedScheme] =
    useState<SchemeRuleDocument | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const mobileDrawerRef = useRef<HTMLDialogElement>(null);
  const detailDrawerRef = useRef<HTMLDialogElement>(null);
  const profileDrawerRef = useRef<HTMLDialogElement>(null);

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  const normalizeServerProfile = useCallback(
    (
      raw: Record<string, unknown> | undefined,
      userName?: string,
      preferences?: { language?: string; role?: string }
    ): DashboardProfile => {
      const merged: DashboardProfile = {
        name:
          typeof raw?.name === "string" && raw.name.trim()
            ? raw.name.trim()
            : userName?.trim() || DEFAULT_PROFILE.name,
        language:
          (raw?.language as DashboardProfile["language"]) ??
          (preferences?.language as DashboardProfile["language"]) ??
          "en",
        role:
          (raw?.role as DashboardProfile["role"]) ??
          (preferences?.role as DashboardProfile["role"]) ??
          "self",
        age: typeof raw?.age === "number" ? raw.age : undefined,
        gender: raw?.gender as GenderOption | undefined,
        state: typeof raw?.state === "string" ? raw.state : undefined,
        area: raw?.area as AreaOption | undefined,
        occupation: raw?.occupation as OccupationOption | undefined,
        category: raw?.category as CategoryOption | undefined,
        income: raw?.income as IncomeBand | undefined,
        hasDisability:
          typeof raw?.hasDisability === "boolean"
            ? raw.hasDisability
            : undefined,
        disabilityTier: raw?.disabilityTier as DisabilityTier | undefined,
      };
      return merged;
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();

    async function fetchProfile() {
      try {
        const res = await fetch("/api/profile", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.replace("/signin?next=/dashboard");
          return;
        }
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              data: {
                user?: { name?: string; email?: string; isAdmin?: boolean };
                account?: { email?: string; isAdmin?: boolean };
                profile?: Record<string, unknown>;
                preferences?: { language?: string; role?: string };
                version?: number;
              };
            }
          | null;

        if (json?.ok) {
          if (typeof json.data.version === "number") {
            profileVersionRef.current = json.data.version;
          }
          setIsAdmin(
            Boolean(json.data.account?.isAdmin || json.data.user?.isAdmin)
          );
          setAccountEmail(
            json.data.account?.email ?? json.data.user?.email ?? ""
          );
          setProfile(
            normalizeServerProfile(
              json.data.profile,
              json.data.user?.name,
              json.data.preferences
            )
          );
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setAnnouncement("Could not load your saved profile.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsProfileLoading(false);
        }
      }
    }

    async function loadSchemes() {
      try {
        const docs = await fetchActiveSchemes();
        if (!controller.signal.aborted) {
          setLiveSchemes(docs);
          setSchemesError(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSchemesError("Could not load official schemes.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSchemesLoading(false);
        }
      }
    }

    fetchProfile();
    void loadSchemes();

    try {
      const raw = window.localStorage.getItem(BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedIds(parsed);
      }
    } catch {
      // Ignore blocked storage
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);

    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);

    const onMediaChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        const next = readStoredTheme();
        setThemePref(next);
        applyColorSchemeMeta(next);
      }
    };

    mq.addEventListener("change", onMediaChange);
    window.addEventListener("storage", onStorage);
    return () => {
      controller.abort();
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveAbortRef.current?.abort();
      mq.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [normalizeServerProfile, router]);

  const handleToggleTheme = () => {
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

  const toggleBookmark = (scheme: SchemeRuleDocument) => {
    setSavedIds((prev) => {
      const exists = prev.includes(scheme.slug);
      const next = exists
        ? prev.filter((id) => id !== scheme.slug)
        : [...prev, scheme.slug];
      try {
        window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // Ignore blocked storage
      }
      setAnnouncement(
        exists
          ? `Removed ${scheme.name} from saved schemes`
          : `Saved ${scheme.name}`
      );
      return next;
    });
  };

  const flushProfilePatch = useCallback(async () => {
    const patch = { ...pendingPatchRef.current };
    pendingPatchRef.current = {};
    if (Object.keys(patch).length === 0) return;

    saveAbortRef.current?.abort();
    const controller = new AbortController();
    saveAbortRef.current = controller;

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          ...patch,
          ...(profileVersionRef.current !== undefined
            ? { expectedVersion: profileVersionRef.current }
            : {}),
        }),
      });

      if (res.status === 401) {
        router.replace("/signin?next=/dashboard");
        return;
      }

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
              details?: {
                profile?: Record<string, unknown>;
                preferences?: { language?: string; role?: string };
                version?: number;
              };
            };
          }
        | null;

      if (res.status === 409 && json && !json.ok && json.error?.details) {
        const latest = json.error.details;
        if (typeof latest.version === "number") {
          profileVersionRef.current = latest.version;
        }
        setProfile(
          normalizeServerProfile(latest.profile, undefined, latest.preferences)
        );
        setAnnouncement(
          "Profile updated in another tab. Reloaded the latest version."
        );
        return;
      }

      if (json?.ok && typeof json.data.version === "number") {
        profileVersionRef.current = json.data.version;
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setAnnouncement("Could not save profile change.");
      }
    }
  }, [normalizeServerProfile, router]);

  const queueProfilePatch = useCallback(
    (patch: Record<string, unknown>) => {
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void flushProfilePatch();
      }, 400);
    },
    [flushProfilePatch]
  );

  const updateProfileField = <K extends keyof DashboardProfile>(
    key: K,
    val: DashboardProfile[K]
  ) => {
    setProfile((prev) => ({ ...prev, [key]: val }));
    queueProfilePatch({ [key]: val === undefined ? null : val });
  };

  const activeLang: Lang =
    profile.language === "hi" || profile.language === "mr"
      ? profile.language
      : "en";

  const handleLanguageChange = (nextLang: Lang) => {
    updateProfileField("language", nextLang);
    try {
      window.localStorage.setItem("schemio-lang", nextLang);
      document.documentElement.lang = nextLang;
    } catch {
      // Ignore storage errors
    }
    setAnnouncement(
      nextLang === "hi"
        ? "भाषा हिंदी में बदली गई"
        : nextLang === "mr"
          ? "भाषा मराठीत बदलली"
          : "Language switched to English"
    );
  };

  const localizedChipFilters: { id: ChipFilter; label: string }[] = useMemo(
    () => [
      { id: "all", label: t(activeLang, "dash.filterAll") },
      { id: "Central", label: t(activeLang, "dash.filterCentral") },
      { id: "Maharashtra", label: t(activeLang, "dash.filterMaharashtra") },
      { id: "Disability", label: t(activeLang, "dash.filterDisability") },
      { id: "Education", label: t(activeLang, "dash.filterEducation") },
      { id: "Farmers", label: t(activeLang, "dash.filterFarmers") },
      { id: "Women", label: t(activeLang, "dash.filterWomen") },
    ],
    [activeLang]
  );

  const localizedSortOptions: SelectOption[] = useMemo(
    () => [
      { value: "match", label: t(activeLang, "dash.sortMatch") },
      { value: "online", label: t(activeLang, "dash.sortOnline") },
      { value: "alpha", label: t(activeLang, "dash.sortAlpha") },
    ],
    [activeLang]
  );

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      router.replace("/signin");
      router.refresh();
    }
  };

  const derivedFacts = useMemo(() => profileToFacts(profile).facts, [profile]);

  const evaluated = useMemo(() => {
    if (liveSchemes.length === 0) return [];
    const results = evaluateSchemes(derivedFacts, liveSchemes);
    const bySlug = new Map(results.map((r) => [r.slug, r]));
    return liveSchemes.map((scheme) => {
      const evalResult = bySlug.get(scheme.slug)!;
      return {
        scheme,
        evalResult,
        status: toVerdictStatus(evalResult.verdict),
        mode: mapApplicationMode(scheme.applicationMode),
        displayName: getLocalizedSchemeName(scheme, profile.language),
      };
    });
  }, [derivedFacts, liveSchemes, profile.language]);

  const eligibleCount = useMemo(
    () => evaluated.filter((item) => item.status === "eligible").length,
    [evaluated]
  );

  const profileCompleteness = useMemo(
    () => computeProfileCompleteness(profile),
    [profile]
  );

  const needsInfoSummary = useMemo(() => {
    const schemesNeedingInfo = evaluated.filter(
      (item) => item.status === "needs_info"
    );
    const missingFacts = new Set<string>();
    for (const item of schemesNeedingInfo) {
      for (const u of item.evalResult.unknown) {
        missingFacts.add(u.predicate.fact);
      }
    }
    return {
      schemeCount: schemesNeedingInfo.length,
      questionCount: missingFacts.size,
    };
  }, [evaluated]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = evaluated.filter(({ scheme, status, displayName }) => {
      if (navSection === "eligible" && status !== "eligible") {
        return false;
      }
      if (navSection === "saved" && !savedIds.includes(scheme.slug)) {
        return false;
      }
      if (!matchesChipFilter(scheme, chipFilter)) {
        return false;
      }
      if (q) {
        const hay = `${displayName} ${scheme.name} ${scheme.department} ${scheme.benefitSummary} ${scheme.level} ${scheme.state ?? ""} ${scheme.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "alpha") {
        return a.displayName.localeCompare(b.displayName);
      }
      if (sortMode === "online") {
        const m = MODE_RANK[a.mode] - MODE_RANK[b.mode];
        if (m !== 0) return m;
      }
      const v = VERDICT_RANK[a.status] - VERDICT_RANK[b.status];
      if (v !== 0) return v;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [chipFilter, evaluated, navSection, savedIds, searchQuery, sortMode]);

  const openDetails = (scheme: SchemeRuleDocument) => {
    setSelectedScheme(scheme);
    window.requestAnimationFrame(() => detailDrawerRef.current?.showModal());
  };

  const selectedEntry = selectedScheme
    ? evaluated.find((e) => e.scheme.slug === selectedScheme.slug) ?? null
    : null;

  const selectedPlan: ActionPlan | null = useMemo(() => {
    if (!selectedScheme) return null;
    try {
      return buildActionPlan(selectedScheme, derivedFacts, DOCUMENTS_MAP, new Date());
    } catch {
      return null;
    }
  }, [selectedScheme, derivedFacts]);

  const profileSummaryChips = [
    profile.state,
    profile.occupation ? OCCUPATION_LABELS[profile.occupation] : undefined,
    profile.hasDisability
      ? profile.disabilityTier
        ? `PwD ${profile.disabilityTier}%+`
        : "PwD"
      : undefined,
  ].filter(Boolean) as string[];

  const resetFilters = () => {
    setNavSection("all");
    setChipFilter("all");
    setSearchQuery("");
    setAnnouncement("Filters cleared");
  };

  const renderSidebarContent = (inDrawer = false) => (
    <div className="flex h-full flex-col justify-between gap-6">
      <div>
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-full pe-2 text-[var(--color-text-heading)] no-underline"
          >
            <SchemioLogo className="h-[24px] w-[24px] shrink-0" />
            <span className="text-[1.0625rem] font-semibold tracking-[-0.025em]">
              Schemio
            </span>
          </Link>
          {inDrawer && (
            <button
              type="button"
              onClick={() => mobileDrawerRef.current?.close()}
              aria-label="Close navigation"
              className="schemio-btn inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav aria-label="Dashboard sections" className="mt-6 space-y-1">
          {(
            [
              {
                id: "all" as const,
                label: t(activeLang, "dash.navAll"),
                icon: LayoutGrid,
                count: liveSchemes.length,
              },
              {
                id: "eligible" as const,
                label: t(activeLang, "dash.navEligible"),
                icon: CheckCircle2,
                count: eligibleCount,
              },
              {
                id: "saved" as const,
                label: t(activeLang, "dash.navSaved"),
                icon: Bookmark,
                count: savedIds.length,
              },
            ] as const
          ).map(({ id, label, icon: Icon, count }) => {
            const active = navSection === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setNavSection(id);
                  if (inDrawer) mobileDrawerRef.current?.close();
                }}
                className={`schemio-btn relative flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[0.875rem] ${
                  active
                    ? "font-medium text-[var(--color-text-heading)]"
                    : "font-normal text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]/60 hover:text-[var(--color-text-heading)]"
                }`}
              >
                {active && !inDrawer && (
                  <motion.span
                    layoutId="dash-nav-active"
                    aria-hidden="true"
                    transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                    className="absolute inset-0 rounded-lg bg-[var(--color-bg-surface-hover)]"
                  />
                )}
                {active && inDrawer && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-[var(--color-bg-surface-hover)]"
                  />
                )}
                <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0 opacity-80" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </span>
                <span className="relative z-10 shrink-0 tabular-nums text-[0.75rem] text-[var(--color-text-placeholder)]">
                  <AnimatedCounter value={count} duration={0.45} />
                </span>
              </button>
            );
          })}

          <div className="my-2.5 border-t border-[var(--color-border-hairline)]" />

          {isAdmin && (
            <button
              type="button"
              aria-current={navSection === "admin" ? "page" : undefined}
              onClick={() => {
                setNavSection("admin");
                if (inDrawer) mobileDrawerRef.current?.close();
              }}
              className={`schemio-btn relative flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[0.875rem] ${
                navSection === "admin"
                  ? "bg-[var(--color-accent-solid)]/14 font-semibold text-[var(--color-accent-solid)]"
                  : "font-medium text-[var(--color-accent-solid)] hover:bg-[var(--color-bg-surface-hover)]/70"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="truncate">Admin Studio</span>
              </span>
              <span className="rounded-full bg-[var(--color-accent-solid)] px-1.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-[var(--color-text-on-accent)]">
                Admin
              </span>
            </button>
          )}

          <Link
            href="/copilot"
            className="schemio-btn flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[0.875rem] font-normal text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)]/60 hover:text-[var(--color-text-heading)]"
          >
            <MessageSquare className="h-4 w-4 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
            <span>{t(activeLang, "copilot.title")}</span>
          </Link>

          <Link
            href="/alerts"
            onClick={() => {
              if (inDrawer) mobileDrawerRef.current?.close();
            }}
            className="schemio-btn flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[0.875rem] font-normal text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)]/60 hover:text-[var(--color-text-heading)]"
          >
            <Bell className="h-4 w-4 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
            <span>{t(activeLang, "dash.navAlerts")}</span>
          </Link>

          <Link
            href="/evaluate"
            onClick={() => {
              if (inDrawer) mobileDrawerRef.current?.close();
            }}
            className="schemio-btn flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[0.875rem] font-normal text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)]/60 hover:text-[var(--color-text-heading)]"
          >
            <FlaskConical className="h-4 w-4 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
            <span>{t(activeLang, "dash.navSandbox")}</span>
          </Link>
        </nav>
      </div>

      {/* Bottom Profile Completeness & Account Row */}
      <div className="space-y-3 border-t border-[var(--color-border-hairline)] pt-3.5">
        <div className="px-1">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/profile"
              className="text-[0.75rem] font-medium text-[var(--color-text-heading)] no-underline hover:underline"
            >
              Profile
            </Link>
            <button
              type="button"
              onClick={() => {
                if (inDrawer) mobileDrawerRef.current?.close();
                profileDrawerRef.current?.showModal();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Quick edit</span>
            </button>
          </div>

          {/* Crisp minimal completeness track */}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--color-accent-solid)] transition-[width] duration-300 ease-out"
                style={{ width: `${isProfileLoading ? 0 : profileCompleteness.percent}%` }}
              />
            </div>
            <span className="shrink-0 tabular-nums text-[0.6875rem] text-[var(--color-text-placeholder)]">
              {isProfileLoading ? "—" : `${profileCompleteness.percent}%`}
            </span>
          </div>

          {!isProfileLoading && profileSummaryChips.length > 0 ? (
            <p className="mt-1.5 truncate text-[0.6875rem] text-[var(--color-text-placeholder)]">
              {profileSummaryChips.join(" · ")}
            </p>
          ) : !isProfileLoading ? (
            <p className="mt-1.5 text-[0.6875rem] text-[var(--color-text-placeholder)]">
              Add details to match faster
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-1">
          <Link
            href="/profile"
            className="schemio-btn inline-flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-[0.8125rem] font-medium text-[var(--color-text-primary)] no-underline hover:bg-[var(--color-bg-surface-hover)]/60"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-surface-hover)] text-[var(--color-text-heading)]">
              <User className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
            </span>
            {isProfileLoading ? (
              <span className="h-3 w-20 animate-pulse rounded-full bg-[var(--color-bg-surface-hover)]" />
            ) : (
              <span className="truncate">{profile.name}</span>
            )}
          </Link>

          <NotificationBell
            count={eligibleCount}
            size={32}
            color="green"
            title="WhatsApp alerts"
            aria-label="Open WhatsApp alerts"
            onClick={() => {
              if (inDrawer) mobileDrawerRef.current?.close();
              router.push("/alerts");
            }}
            className="shrink-0 bg-transparent hover:bg-[var(--color-bg-surface-hover)]"
          />

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            aria-label="Sign out"
            title="Sign out"
            className="schemio-btn grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[var(--color-text-placeholder)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] disabled:opacity-50"
          >
            <LogOut className="h-[15px] w-[15px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={
              isDarkRendered ? "Switch to day mode" : "Switch to night mode"
            }
            className="schemio-btn grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[var(--color-text-placeholder)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <span className="theme-toggle-icon theme-icon-to-dark" aria-hidden="true">
              <Moon className="h-[15px] w-[15px]" strokeWidth={1.75} />
            </span>
            <span className="theme-toggle-icon theme-icon-to-light" aria-hidden="true">
              <Sun className="h-[15px] w-[15px]" strokeWidth={1.75} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] w-full bg-[var(--color-bg-base)] text-[var(--color-text-primary)]">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[var(--color-border-hairline)] bg-[var(--color-bg-base)]/95 px-3 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => mobileDrawerRef.current?.showModal()}
          aria-label="Open navigation menu"
          className="schemio-btn inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[var(--color-text-heading)] no-underline"
        >
          <SchemioLogo className="h-5 w-5" />
          <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">
            Schemio
          </span>
        </Link>
        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={
            isDarkRendered ? "Switch to day mode" : "Switch to night mode"
          }
          className="schemio-btn grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
        >
          <span className="theme-toggle-icon theme-icon-to-dark" aria-hidden="true">
            <Moon className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <span className="theme-toggle-icon theme-icon-to-light" aria-hidden="true">
            <Sun className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </button>
      </header>

      {/* Full-bleed Architectural Split Shell: Quiet Hairline Rail + Open Editorial Canvas */}
      <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)]">
        {/* Desktop Quiet Left Sidebar Rail */}
        <aside
          aria-label="Dashboard navigation"
          className="schemio-scroll hidden lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:flex-col lg:overflow-y-auto lg:overscroll-contain lg:border-e lg:border-[var(--color-border-hairline)] lg:bg-[var(--color-bg-rail)] lg:p-4"
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Main Schemes Workspace */}
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-[1180px] min-w-0 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8"
        >
          {/* Editorial Page Header + Quiet Co-Pilot Action */}
          <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="min-w-0">
              <h1 className="font-serif text-[clamp(1.75rem,3vw,2.25rem)] font-normal leading-[1.12] tracking-[-0.025em] text-[var(--color-text-heading)]">
                {navSection === "admin"
                  ? "Admin Studio"
                  : navSection === "eligible"
                    ? t(activeLang, "dash.headingEligible")
                    : navSection === "saved"
                      ? t(activeLang, "dash.headingSaved")
                      : t(activeLang, "dash.headingAll")}
              </h1>
              <p className="mt-1.5 text-[0.875rem] text-[var(--color-text-secondary)]">
                {isSchemesLoading ? (
                  t(activeLang, "scheme.loading")
                ) : activeLang !== "en" ? (
                  t(activeLang, "dash.statsChecked", {
                    total: evaluated.length,
                    eligible: eligibleCount,
                  })
                ) : needsInfoSummary.schemeCount > 0 ? (
                  <>
                    <AnimatedCounter
                      value={evaluated.length}
                      duration={0.45}
                      className="font-medium text-[var(--color-text-heading)]"
                    />{" "}
                    official schemes ·{" "}
                    <AnimatedCounter
                      value={eligibleCount}
                      duration={0.45}
                      className="font-medium text-[var(--color-badge-eligible-text)]"
                    />{" "}
                    eligible · answer{" "}
                    <AnimatedCounter
                      value={needsInfoSummary.questionCount}
                      duration={0.45}
                      className="font-medium text-[var(--color-text-heading)]"
                    />{" "}
                    quick {needsInfoSummary.questionCount === 1 ? "question" : "questions"} to verify{" "}
                    <AnimatedCounter value={needsInfoSummary.schemeCount} duration={0.45} />
                  </>
                ) : (
                  <>
                    <span className="tabular-nums font-medium text-[var(--color-text-heading)]">
                      {evaluated.length}
                    </span>{" "}
                    official schemes checked ·{" "}
                    <span className="tabular-nums font-medium text-[var(--color-badge-eligible-text)]">
                      {eligibleCount}
                    </span>{" "}
                    eligible
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Dynamic EN / HI / MR Language Switcher */}
              <div
                role="group"
                aria-label={t(activeLang, "copilot.languageLabel")}
                className="inline-flex shrink-0 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-0.5 shadow-[var(--shadow-dash-surface)]"
              >
                {LANG_SWITCH_OPTIONS.map((opt) => {
                  const active = activeLang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleLanguageChange(opt.code)}
                      className={`min-h-8 cursor-pointer rounded-full px-2.5 text-[0.75rem] font-semibold transition-colors ${
                        active
                          ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                          : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {isAdmin && navSection !== "admin" && (
                <button
                  type="button"
                  onClick={() => setNavSection("admin")}
                  className="schemio-btn inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)]/10 px-4 text-[0.8125rem] font-semibold text-[var(--color-accent-solid)] hover:bg-[var(--color-accent-solid)]/18"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Add Scholarship</span>
                </button>
              )}

              {!isSchemesLoading && needsInfoSummary.schemeCount > 0 && (
                <Link
                  href="/copilot"
                  className="schemio-btn inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-4 text-[0.8125rem] font-medium text-[var(--color-text-on-accent)] no-underline shadow-[var(--shadow-dash-surface)] hover:bg-[var(--color-accent-solid-hover)]"
                >
                  <span>{t(activeLang, "dash.verifyCopilot")}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                </Link>
              )}
            </div>
          </header>

          {isAdmin && navSection === "admin" ? (
            <AdminAddSchemePanel
              adminEmail={accountEmail}
              onSchemePublished={async () => {
                clearSchemeCache();
                const fresh = await fetchActiveSchemes({ force: true });
                setLiveSchemes(fresh);
                setAnnouncement("New scholarship published and visible to all users.");
              }}
              onViewAllSchemes={() => setNavSection("all")}
            />
          ) : (
            <>
          {/* Clean Borderless Toolbar: Sliding Filter Pills + Recessed Search + Full-width Sort */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-hairline)] pb-4">
            <div
              role="group"
              aria-label="Filter schemes"
              className="no-scrollbar -ms-1 flex min-w-0 items-center gap-1 overflow-x-auto"
            >
              {localizedChipFilters.map((chip) => {
                const active = chipFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setChipFilter(chip.id)}
                    className={`schemio-btn relative inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-3 text-[0.8125rem] font-medium transition-colors ${
                      active
                        ? "text-[var(--color-text-on-accent)]"
                        : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]/65 hover:text-[var(--color-text-heading)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="dash-chip-pill"
                        aria-hidden="true"
                        transition={{ type: "spring", duration: 0.28, bounce: 0.14 }}
                        className="absolute inset-0 rounded-full bg-[var(--color-accent-solid)]"
                      />
                    )}
                    <span className="relative z-10">{chip.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
              <div className="relative min-w-0 flex-1 sm:w-[216px]">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-text-placeholder)]"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search schemes"
                  placeholder={t(activeLang, "dash.searchPlaceholder")}
                  className="h-9 w-full rounded-full border border-transparent bg-[var(--color-bg-surface-hover)]/60 ps-9 pe-8 text-[1rem] text-[var(--color-text-heading)] placeholder:text-[var(--color-text-placeholder)] transition-colors focus:border-[var(--color-border-subtle)] focus:bg-[var(--color-bg-elevated)] focus:outline-none sm:text-[0.8125rem]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute end-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="w-[158px] shrink-0">
                <span id="dash-sort-label" className="sr-only">
                  Sort schemes
                </span>
                <PersonalizedSelect
                  id="dash-sort"
                  name="sort"
                  labelId="dash-sort-label"
                  value={sortMode}
                  onChange={(v) => setSortMode(v as SortMode)}
                  options={localizedSortOptions}
                  placeholder="Sort"
                />
              </div>
            </div>
          </div>

          {/* 3-Column Scheme Cards Grid */}
          {isSchemesLoading ? (
            <div
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
              aria-label="Loading schemes"
            >
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="h-[228px] animate-pulse rounded-2xl bg-[var(--color-bg-surface-hover)]/55"
                />
              ))}
            </div>
          ) : schemesError ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-elevated)] px-6 py-16 text-center">
              <p className="text-[1rem] font-semibold text-[var(--color-text-heading)]">
                {schemesError}
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsSchemesLoading(true);
                  setSchemesError(null);
                  void fetchActiveSchemes({ force: true })
                    .then((docs) => setLiveSchemes(docs))
                    .catch(() =>
                      setSchemesError("Could not load official schemes.")
                    )
                    .finally(() => setIsSchemesLoading(false));
                }}
                className="schemio-btn mt-4 min-h-10 cursor-pointer rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
              >
                Retry
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-elevated)] px-6 py-16 text-center">
              <p className="text-[1rem] font-semibold text-[var(--color-text-heading)]">
                {t(activeLang, "dash.noMatchesTitle")}
              </p>
              <p className="mt-1 text-[0.875rem] text-[var(--color-text-secondary)]">
                {t(activeLang, "dash.noMatchesBody")}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="schemio-btn mt-4 min-h-10 cursor-pointer rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
              >
                {t(activeLang, "dash.resetFilters")}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map(({ scheme, status, mode, displayName }, idx) => {
                const isSaved = savedIds.includes(scheme.slug);
                const mediaOpts = {
                  coverImageUrl: scheme.metadata?.coverImageUrl,
                  tags: scheme.tags,
                };
                const media = getSchemeMedia(scheme.slug, mediaOpts);
                const mediaAlt = getSchemeMediaAlt(
                  scheme.slug,
                  activeLang,
                  mediaOpts
                );
                const isUnoptimizedArt =
                  media.imageUrl.endsWith(".svg") ||
                  media.imageUrl.startsWith("data:");
                const detailHref = `/schemes/${encodeURIComponent(scheme.slug)}`;
                const deadlineLabel = scheme.deadline
                  ? scheme.deadline.type === "rolling"
                    ? t(activeLang, "scheme.deadlineRolling")
                    : scheme.deadline.date ?? scheme.deadline.label
                  : null;
                return (
                  <motion.article
                    key={scheme.slug}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: reduced ? 0 : 0.22,
                      delay: reduced ? 0 : Math.min(idx * 0.025, 0.16),
                      ease: [0.23, 1, 0.32, 1],
                    }}
                    className="group flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--color-border-hairline)] bg-[var(--color-bg-elevated)] shadow-[var(--shadow-dash-surface)] transition-[transform,box-shadow,border-color] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-[var(--color-border-subtle)] hover:shadow-[var(--shadow-dash-card-hover)]"
                  >
                    <div>
                      {/* Minimalist Flat-Vector SVG Illustration / Admin Cover (Zero CLS aspect-[16/9]) */}
                      <Link
                        href={detailHref}
                        className={`relative block aspect-[16/9] w-full overflow-hidden bg-gradient-to-br ${media.fallbackGradient}`}
                      >
                        <Image
                          src={media.imageUrl}
                          alt={mediaAlt}
                          fill
                          unoptimized={isUnoptimizedArt}
                          priority={idx < 2}
                          fetchPriority={idx < 2 ? "high" : undefined}
                          loading={idx < 2 ? undefined : "lazy"}
                          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                          className={`object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03] ${
                            isUnoptimizedArt
                              ? ""
                              : "outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                          }`}
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent"
                        />
                        <span className="absolute bottom-2.5 start-3 rounded-full bg-white/92 px-2.5 py-0.5 text-[0.6875rem] font-semibold text-[#1b2214] shadow-xs">
                          {formatLevelBadge(scheme)}
                        </span>
                      </Link>

                      <div className="p-5 pb-0">
                        {/* Top Meta Row: Status Pill + Bookmark */}
                        <div className="flex items-center justify-between gap-2">
                          <StatusPill status={status} lang={activeLang} />

                          <button
                            type="button"
                            onClick={() => toggleBookmark(scheme)}
                            aria-pressed={isSaved}
                            aria-label={
                              isSaved
                                ? `Remove ${displayName} from saved`
                                : `Save ${displayName}`
                            }
                            className={`schemio-btn -me-1.5 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-opacity ${
                              isSaved
                                ? "text-[var(--color-accent-solid)] opacity-100"
                                : "text-[var(--color-text-placeholder)] opacity-55 hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] hover:opacity-100"
                            }`}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${isSaved ? "fill-current" : ""}`}
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        {/* Title, Benefit & Quiet Department */}
                        <h2 className="mt-2.5 line-clamp-2 min-w-0 text-[1.0625rem] font-semibold leading-[1.3] tracking-[-0.02em] text-[var(--color-text-heading)]">
                          <Link
                            href={detailHref}
                            className="text-inherit no-underline hover:underline underline-offset-4"
                          >
                            {displayName}
                          </Link>
                        </h2>
                        <p className="mt-1.5 line-clamp-2 text-[0.84375rem] leading-[1.5] text-[var(--color-text-secondary)]">
                          {scheme.benefitSummary}
                        </p>
                        <p className="mt-2.5 line-clamp-1 text-[0.75rem] text-[var(--color-text-placeholder)]">
                          {scheme.department}
                        </p>
                      </div>
                    </div>

                    {/* Footer: Quiet Meta Left + View Details & Apply Right */}
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--color-border-hairline)] px-5 py-3.5">
                      <span className="truncate text-[0.75rem] text-[var(--color-text-placeholder)]">
                        {mode}
                        {deadlineLabel ? ` · ${deadlineLabel}` : ""}
                      </span>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Link
                          href={detailHref}
                          className="schemio-btn inline-flex h-8 items-center rounded-full px-2.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                        >
                          {t(activeLang, "dash.viewDetails")}
                        </Link>

                        <a
                          href={scheme.officialPortalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="schemio-btn inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--color-bg-surface-hover)] px-3 text-[0.75rem] font-semibold text-[var(--color-text-heading)] no-underline transition-colors hover:bg-[var(--color-accent-solid)] hover:text-[var(--color-text-on-accent)]"
                        >
                          <span>{t(activeLang, "dash.apply")}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Left Navigation Drawer */}
      <dialog
        ref={mobileDrawerRef}
        aria-label="Dashboard navigation"
        onClick={(e) => {
          if (e.target === mobileDrawerRef.current) mobileDrawerRef.current?.close();
        }}
        className="schemio-drawer schemio-drawer-left p-5"
      >
        {renderSidebarContent(true)}
      </dialog>

      {/* Scheme Details Slide-Over Drawer */}
      <dialog
        ref={detailDrawerRef}
        aria-label={selectedEntry ? `${selectedEntry.displayName} details` : "Scheme details"}
        onClick={(e) => {
          if (e.target === detailDrawerRef.current) detailDrawerRef.current?.close();
        }}
        className="schemio-drawer"
      >
        {selectedEntry && (() => {
          const { scheme, evalResult, status, displayName } = selectedEntry;
          const allTrace: { item: PredicateResult; state: "pass" | "unknown" | "fail" }[] = [
            ...evalResult.passed.map((item) => ({ item, state: "pass" as const })),
            ...evalResult.unknown.map((item) => ({ item, state: "unknown" as const })),
            ...evalResult.failed.fixableGaps.map((item) => ({ item, state: "fail" as const })),
            ...evalResult.failed.hardExclusions.map((item) => ({ item, state: "fail" as const })),
          ];
          const totalRules = allTrace.length;
          const unverifiedCount = allTrace.filter(
            (r) => r.item.predicate.citation.unverified === true
          ).length;

          return (
            <div className="flex h-full flex-col justify-between overflow-y-auto overscroll-contain p-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                      {formatLevelBadge(scheme)}
                    </span>
                    <StatusPill status={status} lang={activeLang} />
                  </div>
                  <button
                    type="button"
                    onClick={() => detailDrawerRef.current?.close()}
                    aria-label="Close scheme details"
                    className="schemio-btn inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <h2 className="mt-4 text-[1.25rem] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--color-text-heading)]">
                  {displayName}
                </h2>
                <p className="mt-1 text-[0.875rem] font-semibold text-[var(--color-accent-muted)]">
                  {scheme.benefitSummary}
                </p>
                <p className="mt-2 text-[0.875rem] leading-[1.55] text-[var(--color-text-secondary)]">
                  {scheme.department}
                </p>

                {/* Rule Citations from Pure Engine */}
                <div className="mt-6">
                  <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                    Rule check ({evalResult.passed.length}/{totalRules} passed)
                  </h3>
                  <ul className="mt-2.5 space-y-2">
                    {allTrace.map(({ item, state }) => (
                      <li
                        key={item.predicate.id}
                        className="flex items-start gap-2.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/60 p-3 text-[0.8125rem]"
                      >
                        {state === "pass" ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-eligible-text)]"
                            aria-hidden="true"
                          />
                        ) : state === "unknown" ? (
                          <CircleHelp
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-warn-text)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-muted-text)]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block font-medium text-[var(--color-text-heading)]">
                            {item.predicate.citation.summary}
                          </span>
                          <span className="mt-0.5 block text-[0.75rem] text-[var(--color-text-secondary)]">
                            {item.predicate.citation.clauseId} ·{" "}
                            {item.predicate.citation.sourceTitle} · Verified{" "}
                            {item.predicate.citation.verifiedDate}
                          </span>
                          {item.predicate.fixHint && state === "fail" && (
                            <span className="mt-1 block text-[0.75rem] text-[var(--color-text-primary)]">
                              {item.predicate.fixHint}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Ordered Documents from DAG Planner */}
                <div className="mt-6">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                      Ordered documents
                    </h3>
                    {selectedPlan && (
                      <span className="text-[0.6875rem] font-medium tabular-nums text-[var(--color-text-secondary)]">
                        {selectedPlan.criticalPathDays}d critical path ·{" "}
                        {selectedPlan.tripSummary.online} online,{" "}
                        {selectedPlan.tripSummary.visits} visit(s)
                      </span>
                    )}
                  </div>
                  <ol className="mt-2.5 space-y-2">
                    {(selectedPlan?.steps ?? []).map((step, idx) => (
                      <li
                        key={step.docId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] px-3 py-2.5 text-[0.8125rem]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-auth-pill)] text-[0.6875rem] font-semibold tabular-nums text-[var(--color-text-heading)]">
                            {step.isStepZero ? "0" : idx + 1}
                          </span>
                          <span className="truncate font-medium text-[var(--color-text-heading)]">
                            {step.name}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[var(--color-bg-auth-pill)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                          {step.status === "completed"
                            ? "Ready"
                            : mapApplicationMode(step.mode)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="mt-6 border-t border-[var(--color-border-subtle)] pt-4">
                <p className="mb-3 text-[0.75rem] text-[var(--color-text-secondary)]">
                  Registry v{scheme.version} · Checked {scheme.lastVerifiedDate} ·{" "}
                  {totalRules} rules
                  {unverifiedCount > 0
                    ? ` (${unverifiedCount} clause ref pending PDF review)`
                    : ""}
                </p>
                <a
                  href={scheme.officialPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="schemio-btn schemio-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] text-[0.875rem] font-medium text-[var(--color-text-on-accent)] no-underline"
                >
                  <span>Open {getHostnameLabel(scheme.officialPortalUrl)}</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          );
        })()}
      </dialog>

      {/* Quick Profile Edit Drawer */}
      <dialog
        ref={profileDrawerRef}
        aria-label="Edit profile"
        onClick={(e) => {
          if (e.target === profileDrawerRef.current) profileDrawerRef.current?.close();
        }}
        className="schemio-drawer"
      >
        <div className="flex h-full flex-col justify-between overflow-y-auto overscroll-contain p-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
              <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]">
                Your profile
              </h2>
              <button
                type="button"
                onClick={() => profileDrawerRef.current?.close()}
                aria-label="Close profile editor"
                className="schemio-btn inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border-subtle)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* State */}
            <div>
              <span
                id="prof-state-label"
                className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
              >
                State / UT
              </span>
              <PersonalizedSelect
                id="prof-state"
                name="state"
                labelId="prof-state-label"
                value={profile.state ?? ""}
                onChange={(v) => updateProfileField("state", v || undefined)}
                options={STATE_OPTIONS}
                placeholder="Select state"
                searchable
                leadingIcon={<MapPin className="h-4 w-4" strokeWidth={1.75} />}
              />
            </div>

            {/* Occupation */}
            <fieldset>
              <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                Occupation
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(OCCUPATION_LABELS) as OccupationOption[]).map(
                  (occ) => {
                    const active = profile.occupation === occ;
                    return (
                      <label
                        key={occ}
                        data-selected={active ? "true" : "false"}
                        className="auth-radio-pill inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-[0.8125rem] font-medium"
                      >
                        <input
                          type="radio"
                          name="prof-occ"
                          value={occ}
                          checked={active}
                          onChange={() => updateProfileField("occupation", occ)}
                          className="sr-only"
                        />
                        {active && (
                          <Check className="h-3 w-3 shrink-0 text-[var(--color-accent-solid)]" aria-hidden="true" />
                        )}
                        <span>{OCCUPATION_LABELS[occ]}</span>
                      </label>
                    );
                  }
                )}
              </div>
            </fieldset>

            {/* Disability */}
            <fieldset>
              <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                Disability (PwD)
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "none", label: "No", has: false, tier: undefined },
                    { id: "40", label: "40%+", has: true, tier: "40" as DisabilityTier },
                    { id: "80", label: "80%+", has: true, tier: "80" as DisabilityTier },
                  ] as const
                ).map((opt) => {
                  const selected =
                    opt.id === "none"
                      ? profile.hasDisability === false
                      : profile.hasDisability === true &&
                        profile.disabilityTier === opt.tier;
                  return (
                    <label
                      key={opt.id}
                      data-selected={selected ? "true" : "false"}
                      className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center rounded-full px-3 text-[0.8125rem] font-medium"
                    >
                      <input
                        type="radio"
                        name="prof-pwd"
                        checked={selected}
                        onChange={() => {
                          setProfile((prev) => ({
                            ...prev,
                            hasDisability: opt.has,
                            disabilityTier: opt.tier,
                          }));
                          queueProfilePatch({
                            hasDisability: opt.has,
                            disabilityTier: opt.tier ?? null,
                          });
                        }}
                        className="sr-only"
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* Gender & Age */}
            <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Gender
                </legend>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["female", "male", "other"] as GenderOption[]).map((g) => {
                    const selected = profile.gender === g;
                    return (
                      <label
                        key={g}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center rounded-full px-2 text-[0.75rem] font-medium capitalize"
                      >
                        <input
                          type="radio"
                          name="prof-gender"
                          checked={selected}
                          onChange={() => updateProfileField("gender", g)}
                          className="sr-only"
                        />
                        <span>{g}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="prof-age"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Age
                </label>
                <input
                  id="prof-age"
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={profile.age ?? ""}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    updateProfileField(
                      "age",
                      digits ? Math.min(120, Number(digits)) : undefined
                    );
                  }}
                  placeholder="28"
                  className="auth-input h-10 w-full rounded-full px-3 text-[1rem] tabular-nums"
                />
              </div>
            </div>

            {/* Income */}
            <div>
              <span
                id="prof-income-label"
                className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
              >
                Annual income
              </span>
              <PersonalizedSelect
                id="prof-income"
                name="income"
                labelId="prof-income-label"
                value={profile.income ?? ""}
                onChange={(v) =>
                  updateProfileField("income", (v || undefined) as IncomeBand | undefined)
                }
                options={INCOME_OPTIONS}
                placeholder="Select range"
              />
            </div>

            {/* Category & Area */}
            <div className="grid grid-cols-2 gap-3">
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Area
                </legend>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["rural", "urban"] as AreaOption[]).map((a) => {
                    const selected = profile.area === a;
                    return (
                      <label
                        key={a}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-9 cursor-pointer items-center justify-center rounded-full px-2 text-[0.75rem] font-medium capitalize"
                      >
                        <input
                          type="radio"
                          name="prof-area"
                          checked={selected}
                          onChange={() => updateProfileField("area", a)}
                          className="sr-only"
                        />
                        <span>{a}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <span
                  id="prof-cat-label"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Category
                </span>
                <PersonalizedSelect
                  id="prof-cat"
                  name="category"
                  labelId="prof-cat-label"
                  value={profile.category ?? ""}
                  onChange={(v) =>
                    updateProfileField(
                      "category",
                      (v || undefined) as CategoryOption | undefined
                    )
                  }
                  options={[
                    { value: "general", label: "General" },
                    { value: "obc", label: "OBC" },
                    { value: "sc", label: "SC" },
                    { value: "st", label: "ST" },
                    { value: "ews", label: "EWS" },
                    { value: "nt_vjnt", label: "NT / VJNT" },
                  ]}
                  placeholder="Select"
                />
              </div>
            </div>

            {/* Appearance — Rare UI ThemeSelector matched to Schemio tokens */}
            <div className="border-t border-[var(--color-border-hairline)] pt-4">
              <span className="mb-2.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                Appearance
              </span>
              <ThemeSelector
                themes={SCHEMIO_THEMES}
                value={isDarkRendered ? "dark" : "light"}
                onChange={(next) => {
                  if ((next === "dark") !== isDarkRendered) {
                    handleToggleTheme();
                  }
                }}
                itemClassName="w-28"
                className="gap-3"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              profileDrawerRef.current?.close();
              setAnnouncement("Profile updated. Schemes re-evaluated.");
            }}
            className="schemio-btn schemio-btn-primary mt-6 h-11 w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
          >
            Done
          </button>
        </div>
      </dialog>
    </div>
  );
}
