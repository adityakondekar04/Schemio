"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Check,
  FileCheck2,
  Globe,
  LayoutDashboard,
  Moon,
  PanelLeft,
  PanelRight,
  Sun,
  User,
  Users,
} from "lucide-react";
import { ChatPane } from "@/components/copilot/ChatPane";
import { computeVerdictCounts } from "@/components/copilot/copilot-state";
import { HistorySidebar } from "@/components/copilot/HistorySidebar";
import { ResultsPane } from "@/components/copilot/ResultsPane";
import { useCopilot } from "@/components/copilot/useCopilot";
import { SchemioLogo } from "@/components/SchemioLogo";
import { t, type Lang } from "@/lib/i18n";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";

const LANGUAGES: { code: Lang; short: string; native: string; english: string }[] = [
  { code: "en", short: "EN", native: "English", english: "English" },
  { code: "hi", short: "हिं", native: "हिंदी", english: "Hindi" },
  { code: "mr", short: "मरा", native: "मराठी", english: "Marathi" },
];

type MobileTab = "chat" | "results";

const HISTORY_OPEN_KEY = "schemio-copilot-history-open";
const DOSSIER_OPEN_KEY = "schemio-copilot-dossier-open";

export default function CopilotPage() {
  const copilot = useCopilot();
  const reduced = !!useReducedMotion();
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [historyOpenDesktop, setHistoryOpenDesktop] = useState(true);
  const [dossierOpenDesktop, setDossierOpenDesktop] = useState(true);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [highlightedSlug, setHighlightedSlug] = useState<string | null>(null);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const langMenuRef = useRef<HTMLDivElement>(null);
  const historyDrawerRef = useRef<HTMLDialogElement>(null);
  const chatTabRef = useRef<HTMLButtonElement>(null);
  const resultsTabRef = useRef<HTMLButtonElement>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const lang = copilot.language;
  const currentLangItem =
    LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0]!;
  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);
  const counts = computeVerdictCounts(copilot.schemes);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    try {
      const h = window.localStorage.getItem(HISTORY_OPEN_KEY);
      if (h === "true" || h === "false") setHistoryOpenDesktop(h === "true");
      const d = window.localStorage.getItem(DOSSIER_OPEN_KEY);
      if (d === "true" || d === "false") setDossierOpenDesktop(d === "true");
    } catch {
      // Ignore storage errors
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Close language dropdown on outside click or Escape
  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        langMenuRef.current &&
        !langMenuRef.current.contains(e.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLangMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const handleThemeToggle = () => {
    toggleThemeWithTransition(
      isDarkRendered,
      systemDark,
      activeTransitionRef,
      (nextPref, target) => {
        setThemePref(nextPref);
        setAnnouncement(
          t(lang, target === "dark" ? "copilot.themeToDark" : "copilot.themeToLight")
        );
      }
    );
  };

  const handleLangSelect = (nextLang: Lang) => {
    setLangMenuOpen(false);
    void copilot.setLanguage(nextLang);
  };

  const handleToggleHistory = () => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1280px)").matches
    ) {
      setHistoryOpenDesktop((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem(HISTORY_OPEN_KEY, String(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    } else {
      historyDrawerRef.current?.showModal();
    }
  };

  const handleToggleDossier = () => {
    setDossierOpenDesktop((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(DOSSIER_OPEN_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleInspectScheme = useCallback((slug: string) => {
    setDossierOpenDesktop(true);
    setMobileTab("results");
    copilot.clearUnseenResultChanges();
    setHighlightedSlug(slug);

    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedSlug((curr) => (curr === slug ? null : curr));
    }, 2800);

    requestAnimationFrame(() => {
      const el = document.getElementById(`scheme-card-${slug}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    });
  }, [copilot]);

  const selectMobileTab = (tab: MobileTab) => {
    setMobileTab(tab);
    if (tab === "results") {
      copilot.clearUnseenResultChanges();
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    current: MobileTab
  ) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: MobileTab = current === "chat" ? "results" : "chat";
      selectMobileTab(next);
      (next === "chat" ? chatTabRef : resultsTabRef).current?.focus();
    }
  };

  const historyProps = {
    lang,
    items: copilot.history,
    activeSessionId: copilot.sessionId,
    authenticated: copilot.historyAuthenticated,
    loading: copilot.historyLoading,
    onSelect: (id: string) => {
      void copilot.loadSessionById(id);
      historyDrawerRef.current?.close();
      setMobileTab("chat");
    },
    onDelete: (id: string) => void copilot.deleteSessionById(id),
    onNewChat: () => {
      void copilot.startNewSession();
      historyDrawerRef.current?.close();
      setMobileTab("chat");
    },
  };

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.23, 1, 0.32, 1] }}
      className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--color-bg-base)]"
    >
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Minimal, Quiet Top Bar (consistent h-14 across /, /copilot, /profile) */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-hairline)] bg-[var(--color-bg-base)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleHistory}
            aria-label={t(lang, "history.toggle")}
            title={t(lang, "history.toggle")}
            className="schemio-btn grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <Link
            href="/"
            aria-label={t(lang, "copilot.backToHome")}
            className="inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-1.5 text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
          >
            <SchemioLogo className="h-5 w-5 shrink-0" />
            <span className="hidden text-[0.9375rem] font-semibold tracking-[-0.02em] sm:inline">
              {t(lang, "brand.name")}
            </span>
          </Link>

          <span
            aria-hidden="true"
            className="hidden h-3.5 w-px bg-[var(--color-border-subtle)] sm:inline-block"
          />
          <h1 className="truncate px-1 text-[0.8125rem] font-medium text-[var(--color-text-secondary)]">
            {t(lang, "copilot.title")}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Caregiver mode switch — quiet ghost toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={copilot.caregiverMode}
            title={t(lang, "copilot.caregiverHint")}
            onClick={() => void copilot.setCaregiverMode(!copilot.caregiverMode)}
            className={`schemio-btn inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[0.75rem] font-medium transition-colors ${
              copilot.caregiverMode
                ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden md:inline">
              {t(lang, "copilot.caregiverShort")}
            </span>
          </button>

          {/* Rock-solid React Language Dropdown */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={langMenuOpen}
              aria-label={`${t(lang, "copilot.languageLabel")}: ${currentLangItem.native}`}
              onClick={() => setLangMenuOpen((prev) => !prev)}
              className="schemio-btn inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{currentLangItem.short}</span>
            </button>

            {langMenuOpen && (
              <div
                role="menu"
                className="absolute end-0 top-full z-50 mt-1.5 w-44 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1 shadow-[var(--shadow-popover)]"
              >
                {LANGUAGES.map((item) => {
                  const active = lang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => handleLangSelect(item.code)}
                      className={`schemio-btn flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-start text-[0.8125rem] ${
                        active
                          ? "bg-[var(--color-accent-solid)] font-semibold text-[var(--color-text-on-accent)]"
                          : "font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
                      }`}
                    >
                      <span className="flex items-baseline gap-1.5">
                        <span>{item.native}</span>
                        {item.native !== item.english && (
                          <span
                            className={`text-[0.6875rem] ${
                              active ? "opacity-80" : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {item.english}
                          </span>
                        )}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={handleThemeToggle}
            aria-label={t(
              lang,
              isDarkRendered ? "copilot.themeToLight" : "copilot.themeToDark"
            )}
            className="schemio-btn grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            {isDarkRendered ? (
              <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          {/* Profile link */}
          <Link
            href="/profile"
            aria-label={t(lang, "copilot.profileLink")}
            title={t(lang, "copilot.profileLink")}
            className="schemio-btn grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>

          {/* Dashboard link */}
          <Link
            href="/dashboard"
            aria-label={t(lang, "copilot.dashboardLink")}
            title={t(lang, "copilot.dashboardLink")}
            className="schemio-btn grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--color-text-secondary)] no-underline hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <LayoutDashboard className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>

          {/* Desktop Right Dossier Toggle Pill (lg+) */}
          <button
            type="button"
            aria-pressed={dossierOpenDesktop}
            aria-label={t(lang, "dossier.toggle")}
            title={t(lang, "dossier.toggle")}
            onClick={handleToggleDossier}
            className={`schemio-btn ms-0.5 hidden h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[0.75rem] font-medium transition-colors lg:inline-flex ${
              dossierOpenDesktop
                ? "bg-[var(--color-bg-surface-hover)] text-[var(--color-text-heading)]"
                : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            {counts.eligible > 0 ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--color-badge-eligible-text)]"
                />
                <span className="tabular-nums">
                  {t(lang, "history.eligibleBadge", { count: counts.eligible })}
                </span>
              </>
            ) : (
              <>
                <FileCheck2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden xl:inline">{t(lang, "tabs.results")}</span>
              </>
            )}
            <PanelRight className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile two-tab segmented control (< lg) */}
      <div
        role="tablist"
        aria-label={t(lang, "tabs.label")}
        className="grid shrink-0 grid-cols-2 border-b border-[var(--color-border-hairline)] bg-[var(--color-bg-base)] p-1.5 lg:hidden"
      >
        <button
          ref={chatTabRef}
          type="button"
          role="tab"
          id="copilot-tab-chat"
          aria-selected={mobileTab === "chat"}
          aria-controls="copilot-panel-chat"
          tabIndex={mobileTab === "chat" ? 0 : -1}
          onClick={() => selectMobileTab("chat")}
          onKeyDown={(e) => handleTabKeyDown(e, "chat")}
          className={`schemio-btn min-h-9 cursor-pointer rounded-lg text-[0.8125rem] font-semibold transition-colors ${
            mobileTab === "chat"
              ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-heading)] shadow-[var(--shadow-dash-surface)]"
              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]"
          }`}
        >
          {t(lang, "tabs.chat")}
        </button>
        <button
          ref={resultsTabRef}
          type="button"
          role="tab"
          id="copilot-tab-results"
          aria-selected={mobileTab === "results"}
          aria-controls="copilot-panel-results"
          tabIndex={mobileTab === "results" ? 0 : -1}
          onClick={() => selectMobileTab("results")}
          onKeyDown={(e) => handleTabKeyDown(e, "results")}
          className={`schemio-btn inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg text-[0.8125rem] font-semibold transition-colors ${
            mobileTab === "results"
              ? "bg-[var(--color-bg-elevated)] text-[var(--color-text-heading)] shadow-[var(--shadow-dash-surface)]"
              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)]"
          }`}
        >
          <span>{t(lang, "tabs.results")}</span>
          {copilot.unseenResultChanges > 0 && mobileTab !== "results" && (
            <span
              aria-label={t(lang, "tabs.resultsUpdated", {
                count: copilot.unseenResultChanges,
              })}
              className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--color-accent-solid)] px-1.5 py-0.5 text-[0.6875rem] font-bold leading-none text-[var(--color-text-on-accent)] tabular-nums"
            >
              {copilot.unseenResultChanges}
            </span>
          )}
        </button>
      </div>

      {/* Main 3-Pane Adaptive Workspace with smooth animated rails */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Smoothly Collapsible Desktop History Rail (xl+) */}
        <aside
          aria-label={t(lang, "history.toggle")}
          aria-hidden={!historyOpenDesktop}
          className={`hidden h-full shrink-0 overflow-hidden transition-[width,opacity,border-color] duration-200 ease-[var(--ease-drawer)] xl:block ${
            historyOpenDesktop
              ? "w-[244px] border-e border-[var(--color-border-hairline)] opacity-100"
              : "pointer-events-none w-0 border-e border-transparent opacity-0"
          }`}
        >
          <div className="h-full w-[244px]">
            <HistorySidebar {...historyProps} />
          </div>
        </aside>

        {/* Center Chat + Smoothly Collapsible Right Eligibility Dossier */}
        <main id="main-content" className="flex min-h-0 min-w-0 flex-1">
          <div
            id="copilot-panel-chat"
            role="tabpanel"
            aria-labelledby="copilot-tab-chat"
            className={`h-full min-h-0 min-w-0 flex-1 lg:block ${
              mobileTab === "chat" ? "block" : "hidden"
            }`}
          >
            <ChatPane
              sessionId={copilot.sessionId}
              lang={lang}
              messages={copilot.messages}
              facts={copilot.facts}
              schemes={copilot.schemes}
              catalog={copilot.schemeCatalog}
              workflow={copilot.workflow}
              checklist={copilot.checklist}
              selectedSchemeGuide={copilot.selectedSchemeGuide}
              nextQuestion={copilot.nextQuestion}
              starterChips={copilot.starterChips}
              status={copilot.status}
              error={copilot.error}
              onSendMessage={copilot.sendMessage}
              onStopTurn={copilot.stopTurn}
              onAnswerChip={copilot.answerChip}
              onSkipFact={copilot.skipFact}
              onSelectScheme={copilot.selectScheme}
              onToggleDocumentAvailability={copilot.toggleDocumentAvailability}
              onVerifyDocumentFile={copilot.verifyDocumentFile}
              onProceedToApplication={copilot.proceedToApplication}
              onToggleApplicationStep={copilot.toggleApplicationStep}
              onSaveApplicationReference={copilot.saveApplicationReference}
              onRetry={copilot.retry}
              onInspectScheme={handleInspectScheme}
              onAnnounce={setAnnouncement}
            />
          </div>

          <div
            id="copilot-panel-results"
            role="tabpanel"
            aria-labelledby="copilot-tab-results"
            className={`h-full min-h-0 shrink-0 overflow-hidden transition-[width,opacity,border-color] duration-200 ease-[var(--ease-drawer)] ${
              mobileTab === "results" ? "block w-full" : "hidden"
            } lg:block ${
              dossierOpenDesktop
                ? "lg:w-[390px] lg:border-s lg:border-[var(--color-border-hairline)] lg:opacity-100 xl:w-[420px]"
                : "lg:pointer-events-none lg:w-0 lg:border-s lg:border-transparent lg:opacity-0"
            }`}
          >
            <div className="h-full w-full lg:w-[390px] xl:w-[420px]">
              <ResultsPane
                lang={lang}
                facts={copilot.facts}
                provenance={copilot.provenance}
                schemes={copilot.schemes}
                catalog={copilot.schemeCatalog}
                schemesLoading={copilot.schemesLoading}
                schemesError={copilot.schemesError}
                pivots={copilot.pivots}
                readyForReview={copilot.readyForReview}
                busy={copilot.status === "sending" || copilot.status === "booting"}
                highlightedSlug={highlightedSlug}
                onInspectScheme={handleInspectScheme}
                onEditFact={copilot.editFact}
                onRemoveFact={copilot.removeFact}
                onReloadSchemes={copilot.reloadSchemes}
              />
            </div>
          </div>
        </main>
      </div>

      {/* Mobile / Tablet Slide-Over History Drawer */}
      <dialog
        ref={historyDrawerRef}
        aria-label={t(lang, "history.toggle")}
        onClick={(e) => {
          if (e.target === historyDrawerRef.current) {
            historyDrawerRef.current?.close();
          }
        }}
        className="schemio-drawer schemio-drawer-left p-0"
      >
        <HistorySidebar
          {...historyProps}
          onClose={() => historyDrawerRef.current?.close()}
        />
      </dialog>
    </motion.div>
  );
}
