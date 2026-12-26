"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  X,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_PROFILE,
  SCHEMES,
  evaluateScheme,
  type AreaOption,
  type CategoryOption,
  type DashboardProfile,
  type DisabilityTier,
  type GenderOption,
  type IncomeBand,
  type OccupationOption,
  type SchemeCategory,
  type SchemeEvaluation,
  type SchemeItem,
  type SchemeVerdictStatus,
} from "@/data/schemes";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { PersonalizedSelect, type SelectOption } from "./PersonalizedSelect";
import { SchemioLogo } from "./SchemioLogo";

type NavSection = "all" | "eligible" | "saved" | "alerts";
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

function StatusPill({ status }: { status: SchemeVerdictStatus }) {
  if (status === "eligible") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-eligible-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-badge-eligible-text)]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>Eligible</span>
      </span>
    );
  }
  if (status === "needs_info") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-warn-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--color-badge-warn-text)]">
        <CircleHelp className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>Needs info</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-badge-muted-bg)] px-2.5 py-0.5 text-[0.75rem] font-medium text-[var(--color-badge-muted-text)]">
      <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
      <span>Not eligible</span>
    </span>
  );
}

const VERDICT_RANK: Record<SchemeVerdictStatus, number> = {
  eligible: 0,
  needs_info: 1,
  ineligible: 2,
};

const MODE_RANK: Record<SchemeItem["mode"], number> = {
  Online: 0,
  Hybrid: 1,
  "1 Visit": 2,
};

export function DashboardWorkspace() {
  const router = useRouter();
  const [profile, setProfile] = useState<DashboardProfile>(DEFAULT_PROFILE);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const profileVersionRef = useRef<number | undefined>(undefined);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const pendingPatchRef = useRef<Record<string, unknown>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [registryMeta, setRegistryMeta] = useState<
    Record<
      string,
      {
        version: number;
        lastVerifiedDate: string;
        predicateCount: number;
        unverifiedCitationCount: number;
      }
    >
  >({});
  const [navSection, setNavSection] = useState<NavSection>("all");
  const [chipFilter, setChipFilter] = useState<ChipFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("match");
  const [selectedScheme, setSelectedScheme] = useState<SchemeItem | null>(null);
  const [alertPhone, setAlertPhone] = useState("");
  const [alertSaved, setAlertSaved] = useState(false);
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
                user?: { name?: string };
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

    async function fetchRegistryMeta() {
      try {
        const res = await fetch("/api/schemes", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              data: {
                schemes?: {
                  slug: string;
                  version: number;
                  lastVerifiedDate: string;
                  predicateCount: number;
                  unverifiedCitationCount: number;
                }[];
              };
            }
          | null;
        if (!json?.ok || !Array.isArray(json.data.schemes)) return;
        const next: typeof registryMeta = {};
        for (const s of json.data.schemes) {
          next[s.slug] = {
            version: s.version,
            lastVerifiedDate: s.lastVerifiedDate,
            predicateCount: s.predicateCount,
            unverifiedCitationCount: s.unverifiedCitationCount,
          };
        }
        setRegistryMeta(next);
      } catch {
        // Non-blocking enrichment; static fallback metadata remains visible
      }
    }

    fetchProfile();
    fetchRegistryMeta();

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

  const toggleBookmark = (scheme: SchemeItem) => {
    setSavedIds((prev) => {
      const exists = prev.includes(scheme.id);
      const next = exists
        ? prev.filter((id) => id !== scheme.id)
        : [...prev, scheme.id];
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

  const evaluated = useMemo(
    () =>
      SCHEMES.map((scheme) => ({
        scheme,
        evalResult: evaluateScheme(scheme, profile),
      })),
    [profile]
  );

  const eligibleCount = useMemo(
    () => evaluated.filter((item) => item.evalResult.status === "eligible").length,
    [evaluated]
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = evaluated.filter(({ scheme, evalResult }) => {
      if (navSection === "eligible" && evalResult.status !== "eligible") {
        return false;
      }
      if (navSection === "saved" && !savedIds.includes(scheme.id)) {
        return false;
      }
      if (
        chipFilter === "Central" ||
        chipFilter === "Maharashtra"
      ) {
        if (scheme.level !== chipFilter) return false;
      } else if (chipFilter !== "all") {
        if (scheme.category !== (chipFilter as SchemeCategory)) return false;
      }
      if (q) {
        const hay = `${scheme.name} ${scheme.description} ${scheme.benefit} ${scheme.level} ${scheme.category} ${scheme.highlightTag}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "alpha") {
        return a.scheme.name.localeCompare(b.scheme.name);
      }
      if (sortMode === "online") {
        const m = MODE_RANK[a.scheme.mode] - MODE_RANK[b.scheme.mode];
        if (m !== 0) return m;
      }
      const v = VERDICT_RANK[a.evalResult.status] - VERDICT_RANK[b.evalResult.status];
      if (v !== 0) return v;
      return a.scheme.name.localeCompare(b.scheme.name);
    });
  }, [chipFilter, evaluated, navSection, savedIds, searchQuery, sortMode]);

  const openDetails = (scheme: SchemeItem) => {
    setSelectedScheme(scheme);
    window.requestAnimationFrame(() => detailDrawerRef.current?.showModal());
  };

  const selectedEval: SchemeEvaluation | null = selectedScheme
    ? evaluateScheme(selectedScheme, profile)
    : null;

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
                label: "All schemes",
                icon: LayoutGrid,
                count: SCHEMES.length,
              },
              {
                id: "eligible" as const,
                label: "Eligible",
                icon: CheckCircle2,
                count: eligibleCount,
              },
              {
                id: "saved" as const,
                label: "Saved",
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
                className={`schemio-btn flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-[0.875rem] ${
                  active
                    ? "bg-[var(--color-bg-auth-pill)] font-semibold text-[var(--color-text-heading)]"
                    : "font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </span>
                <span className="shrink-0 tabular-nums text-[0.75rem] opacity-75">
                  {count}
                </span>
              </button>
            );
          })}

          <div className="my-2 border-t border-[var(--color-border-subtle)]/70" />

          <Link
            href="/"
            className="schemio-btn flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-[0.875rem] font-medium text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Co-Pilot</span>
          </Link>

          <button
            type="button"
            aria-current={navSection === "alerts" ? "page" : undefined}
            onClick={() => {
              setNavSection("alerts");
              if (inDrawer) mobileDrawerRef.current?.close();
            }}
            className={`schemio-btn flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-[0.875rem] ${
              navSection === "alerts"
                ? "bg-[var(--color-bg-auth-pill)] font-semibold text-[var(--color-text-heading)]"
                : "font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            <Bell className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>WhatsApp alerts</span>
          </button>
        </nav>
      </div>

      {/* Bottom Profile Card & Utilities */}
      <div className="space-y-3">
        <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[0.75rem] font-semibold text-[var(--color-text-heading)]">
              Your profile
            </span>
            <button
              type="button"
              onClick={() => {
                if (inDrawer) mobileDrawerRef.current?.close();
                profileDrawerRef.current?.showModal();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-[0.75rem] font-medium text-[var(--color-accent-solid)] hover:underline"
            >
              <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {isProfileLoading ? (
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="h-5 w-20 animate-pulse rounded-full bg-[var(--color-bg-auth-pill)]" />
                <span className="h-5 w-14 animate-pulse rounded-full bg-[var(--color-bg-auth-pill)]" />
              </div>
            ) : profileSummaryChips.length > 0 ? (
              profileSummaryChips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]"
                >
                  {chip}
                </span>
              ))
            ) : (
              <span className="text-[0.75rem] text-[var(--color-text-secondary)]">
                Add details to match faster
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-full px-2 text-[0.8125rem] font-medium text-[var(--color-text-primary)]">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-auth-pill)] text-[var(--color-text-heading)]">
              <User className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
            </span>
            {isProfileLoading ? (
              <span className="h-3.5 w-20 animate-pulse rounded-full bg-[var(--color-bg-auth-pill)]" />
            ) : (
              <span className="truncate">{profile.name}</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            aria-label="Sign out"
            title="Sign out"
            className="schemio-btn grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)] disabled:opacity-50"
          >
            <LogOut className="h-[15px] w-[15px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={
              isDarkRendered ? "Switch to day mode" : "Switch to night mode"
            }
            className="schemio-btn grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
          >
            <span className="theme-toggle-icon theme-icon-to-dark" aria-hidden="true">
              <Moon className="h-[16px] w-[16px]" strokeWidth={1.75} />
            </span>
            <span className="theme-toggle-icon theme-icon-to-light" aria-hidden="true">
              <Sun className="h-[16px] w-[16px]" strokeWidth={1.75} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] w-full bg-[var(--color-bg-dash-canvas)] p-3 text-[var(--color-text-primary)] sm:p-4">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Mobile Top Bar */}
      <header className="mb-3 flex items-center justify-between rounded-[18px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-rail)] px-3 py-2 shadow-[var(--shadow-dash-surface)] lg:hidden">
        <button
          type="button"
          onClick={() => mobileDrawerRef.current?.showModal()}
          aria-label="Open navigation menu"
          className="schemio-btn inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-primary)]"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[var(--color-text-heading)] no-underline"
        >
          <SchemioLogo className="h-[22px] w-[22px]" />
          <span className="text-[1rem] font-semibold tracking-[-0.02em]">
            Schemio
          </span>
        </Link>
        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={
            isDarkRendered ? "Switch to day mode" : "Switch to night mode"
          }
          className="schemio-btn grid h-10 w-10 cursor-pointer place-items-center rounded-full text-[var(--color-text-primary)]"
        >
          <span className="theme-toggle-icon theme-icon-to-dark" aria-hidden="true">
            <Moon className="h-[16px] w-[16px]" strokeWidth={1.75} />
          </span>
          <span className="theme-toggle-icon theme-icon-to-light" aria-hidden="true">
            <Sun className="h-[16px] w-[16px]" strokeWidth={1.75} />
          </span>
        </button>
      </header>

      {/* Main Split Shell Matching Wireframe: Floating Left Rail + Top Pill Bar + 3-Col Grid */}
      <div className="mx-auto grid min-h-[calc(100dvh-2rem)] max-w-[1440px] grid-cols-1 gap-4 lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* Desktop Floating Left Sidebar Navbar */}
        <aside
          aria-label="Dashboard navigation"
          className="hidden lg:sticky lg:top-4 lg:flex lg:h-[calc(100dvh-2rem)] lg:flex-col lg:rounded-[24px] lg:border lg:border-[var(--color-border-subtle)] lg:bg-[var(--color-bg-dash-rail)] lg:p-4 lg:shadow-[var(--shadow-dash-surface)]"
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Main Schemes Workspace */}
        <main id="main-content" className="flex min-w-0 flex-col gap-4">
          {navSection === "alerts" ? (
            <section
              aria-labelledby="alerts-heading"
              className="mx-auto my-auto w-full max-w-[480px] rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <div className="flex items-center gap-2.5 text-[var(--color-accent-solid)]">
                <Bell className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
                <h1
                  id="alerts-heading"
                  className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
                >
                  WhatsApp alerts
                </h1>
              </div>
              <p className="mt-2 text-[0.875rem] leading-[1.5] text-[var(--color-text-secondary)]">
                Get notified with exact rule citations whenever a new eligible
                scheme launches for your profile.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!alertPhone.trim()) return;
                  setAlertSaved(true);
                  setAnnouncement("WhatsApp alert preview enabled.");
                }}
                className="mt-5 space-y-3"
              >
                <label
                  htmlFor="alert-phone"
                  className="block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  WhatsApp number
                </label>
                <input
                  id="alert-phone"
                  type="tel"
                  inputMode="tel"
                  value={alertPhone}
                  onChange={(e) => {
                    setAlertPhone(e.target.value);
                    if (alertSaved) setAlertSaved(false);
                  }}
                  placeholder="+91 98765 43210"
                  className="auth-input h-11 w-full rounded-full px-4 text-[1rem]"
                />
                <button
                  type="submit"
                  className="schemio-btn schemio-btn-primary h-11 w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
                >
                  {alertSaved ? "Preview alert saved" : "Enable alerts (preview)"}
                </button>
              </form>

              {alertSaved && (
                <p className="mt-3 rounded-xl bg-[var(--color-badge-eligible-bg)] px-3.5 py-2 text-[0.8125rem] font-medium text-[var(--color-badge-eligible-text)]">
                  Twilio WhatsApp webhook integration will connect here.
                </p>
              )}

              <button
                type="button"
                onClick={() => setNavSection("all")}
                className="schemio-btn mt-4 min-h-9 cursor-pointer rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
              >
                ← Back to schemes
              </button>
            </section>
          ) : (
            <>
              {/* Top Horizontal Pill Toolbar (Matching Wireframe Bar) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[20px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] px-3 py-2.5 shadow-[var(--shadow-dash-surface)]">
                {/* Filter Pills */}
                <div
                  role="group"
                  aria-label="Filter schemes"
                  className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto"
                >
                  {CHIP_FILTERS.map((chip) => {
                    const active = chipFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setChipFilter(chip.id)}
                        className={`schemio-btn inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-[0.8125rem] font-medium ${
                          active
                            ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                            : "bg-[var(--color-bg-auth-pill)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-auth-pill-hover)] hover:text-[var(--color-text-heading)]"
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                {/* Search + Sort */}
                <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                  <div className="relative min-w-0 flex-1 sm:w-[210px]">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-placeholder)]"
                      strokeWidth={1.75}
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      aria-label="Search schemes"
                      placeholder="Search schemes…"
                      className="auth-input h-9 w-full rounded-full ps-9 pe-8 text-[1rem] sm:text-[0.8125rem]"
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

                  <div className="w-[138px] shrink-0">
                    <span id="dash-sort-label" className="sr-only">
                      Sort schemes
                    </span>
                    <PersonalizedSelect
                      id="dash-sort"
                      name="sort"
                      labelId="dash-sort-label"
                      value={sortMode}
                      onChange={(v) => setSortMode(v as SortMode)}
                      options={SORT_OPTIONS}
                      placeholder="Sort"
                    />
                  </div>
                </div>
              </div>

              {/* 3-Column Scheme Cards Grid */}
              {visibleItems.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] px-6 py-16 text-center shadow-[var(--shadow-dash-surface)]">
                  <p className="text-[1rem] font-semibold text-[var(--color-text-heading)]">
                    No schemes match these filters
                  </p>
                  <p className="mt-1 text-[0.875rem] text-[var(--color-text-secondary)]">
                    Try clearing your search or switching back to all schemes.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="schemio-btn schemio-btn-primary mt-4 min-h-10 cursor-pointer rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.875rem] font-medium text-[var(--color-text-on-accent)]"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleItems.map(({ scheme, evalResult }) => {
                    const isSaved = savedIds.includes(scheme.id);
                    return (
                      <article
                        key={scheme.id}
                        className="dash-card flex min-w-0 flex-col justify-between rounded-[22px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-5 shadow-[var(--shadow-dash-surface)]"
                      >
                        <div>
                          {/* Top Row: Level + Verdict Pill + Bookmark */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                                {scheme.level}
                              </span>
                              <StatusPill status={evalResult.status} />
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleBookmark(scheme)}
                              aria-pressed={isSaved}
                              aria-label={
                                isSaved
                                  ? `Remove ${scheme.name} from saved`
                                  : `Save ${scheme.name}`
                              }
                              className={`schemio-btn -me-1.5 -mt-1 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full ${
                                isSaved
                                  ? "text-[var(--color-accent-solid)]"
                                  : "text-[var(--color-text-placeholder)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
                              }`}
                            >
                              <Bookmark
                                className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`}
                                strokeWidth={1.85}
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          {/* Title, Benefit & Short Description */}
                          <h2 className="mt-3.5 text-[1rem] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--color-text-heading)]">
                            {scheme.name}
                          </h2>
                          <p className="mt-1 text-[0.8125rem] font-semibold text-[var(--color-accent-muted)]">
                            {scheme.benefit}
                          </p>
                          <p className="mt-2 line-clamp-2 text-[0.8125rem] leading-[1.5] text-[var(--color-text-secondary)]">
                            {scheme.description}
                          </p>

                          {/* Compact Meta Tags */}
                          <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-[var(--color-text-secondary)]">
                            <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5 font-medium">
                              {scheme.mode}
                            </span>
                            <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5">
                              {scheme.highlightTag}
                            </span>
                          </div>
                        </div>

                        {/* Footer Actions: Details + Direct Portal Link */}
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)]/70 pt-3.5">
                          <button
                            type="button"
                            onClick={() => openDetails(scheme)}
                            className="schemio-btn inline-flex min-h-9 cursor-pointer items-center rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
                          >
                            Details
                          </button>

                          <a
                            href={scheme.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="schemio-btn schemio-btn-primary inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--color-accent-solid)] px-3.5 text-[0.8125rem] font-medium text-[var(--color-text-on-accent)] no-underline"
                          >
                            <span>Apply</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                          </a>
                        </div>
                      </article>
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
        aria-label={selectedScheme ? `${selectedScheme.name} details` : "Scheme details"}
        onClick={(e) => {
          if (e.target === detailDrawerRef.current) detailDrawerRef.current?.close();
        }}
        className="schemio-drawer"
      >
        {selectedScheme && selectedEval && (
          <div className="flex h-full flex-col justify-between overflow-y-auto overscroll-contain p-6">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                    {selectedScheme.level}
                  </span>
                  <StatusPill status={selectedEval.status} />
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
                {selectedScheme.name}
              </h2>
              <p className="mt-1 text-[0.875rem] font-semibold text-[var(--color-accent-muted)]">
                {selectedScheme.benefit}
              </p>
              <p className="mt-3 text-[0.875rem] leading-[1.55] text-[var(--color-text-secondary)]">
                {selectedScheme.description}
              </p>

              {/* Rule Citations */}
              <div className="mt-6">
                <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                  Rule check ({selectedEval.passed}/{selectedEval.total} passed)
                </h3>
                <ul className="mt-2.5 space-y-2">
                  {selectedEval.trace.map((item) => (
                    <li
                      key={item.label}
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/60 p-3 text-[0.8125rem]"
                    >
                      {item.result === "pass" ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-badge-eligible-text)]"
                          aria-hidden="true"
                        />
                      ) : item.result === "unknown" ? (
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
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-[0.75rem] text-[var(--color-text-secondary)]">
                          {item.citation}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Ordered Documents */}
              <div className="mt-6">
                <h3 className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-[var(--color-text-secondary)]">
                  Ordered documents
                </h3>
                <ol className="mt-2.5 space-y-2">
                  {selectedScheme.documents.map((doc, idx) => (
                    <li
                      key={doc.name}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] px-3 py-2.5 text-[0.8125rem]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-auth-pill)] text-[0.6875rem] font-semibold tabular-nums text-[var(--color-text-heading)]">
                          {doc.stepZero ? "0" : idx}
                        </span>
                        <span className="truncate font-medium text-[var(--color-text-heading)]">
                          {doc.name}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-[var(--color-bg-auth-pill)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                        {doc.mode}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="mt-6 border-t border-[var(--color-border-subtle)] pt-4">
              {(() => {
                const meta = registryMeta[selectedScheme.slug];
                if (!meta) {
                  return (
                    <p className="mb-3 text-[0.75rem] text-[var(--color-text-secondary)]">
                      Verified {selectedScheme.lastVerified} · Official portal
                    </p>
                  );
                }
                return (
                  <p className="mb-3 text-[0.75rem] text-[var(--color-text-secondary)]">
                    Registry v{meta.version} · Checked {meta.lastVerifiedDate} ·{" "}
                    {meta.predicateCount} rules
                    {meta.unverifiedCitationCount > 0
                      ? ` (${meta.unverifiedCitationCount} clause ref pending PDF review)`
                      : ""}
                  </p>
                );
              })()}
              <a
                href={selectedScheme.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="schemio-btn schemio-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] text-[0.875rem] font-medium text-[var(--color-text-on-accent)] no-underline"
              >
                <span>Open {selectedScheme.portalLabel}</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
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
