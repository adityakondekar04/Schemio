"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Globe,
  LayoutDashboard,
  Moon,
  RotateCcw,
  Sun,
  Users,
} from "lucide-react";
import { ChatPane } from "@/components/copilot/ChatPane";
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

export default function CopilotPage() {
  const copilot = useCopilot();
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const langPopoverRef = useRef<HTMLDivElement>(null);
  const chatTabRef = useRef<HTMLButtonElement>(null);
  const resultsTabRef = useRef<HTMLButtonElement>(null);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const lang = copilot.language;
  const currentLangItem =
    LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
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
    void copilot.setLanguage(nextLang);
    const pop = langPopoverRef.current;
    if (pop && typeof pop.hidePopover === "function") {
      try {
        pop.hidePopover();
      } catch {
        // Already hidden
      }
    }
  };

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

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--color-bg-base)]">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Co-Pilot Top Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            aria-label={t(lang, "copilot.backToHome")}
            className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full text-[var(--color-text-heading)] no-underline"
          >
            <SchemioLogo className="h-6 w-6 shrink-0" />
            <span className="hidden text-[1rem] font-semibold tracking-[-0.02em] sm:inline">
              {t(lang, "brand.name")}
            </span>
          </Link>
          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-[var(--color-border-default)] sm:inline-block"
          />
          <h1 className="truncate text-[0.9375rem] font-semibold text-[var(--color-text-heading)]">
            {t(lang, "copilot.title")}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Caregiver mode switch */}
          <button
            type="button"
            role="switch"
            aria-checked={copilot.caregiverMode}
            title={t(lang, "copilot.caregiverHint")}
            onClick={() => void copilot.setCaregiverMode(!copilot.caregiverMode)}
            className={`schemio-btn inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[0.75rem] font-medium transition-colors sm:px-3 ${
              copilot.caregiverMode
                ? "border-[var(--color-accent-solid)] bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
                : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">
              {t(lang, "copilot.caregiverLabel")}
            </span>
            <span className="md:hidden">
              {t(lang, "copilot.caregiverShort")}
            </span>
          </button>

          {/* Language popover */}
          <div className="relative">
            <button
              type="button"
              popoverTarget="copilot-lang-popover"
              popoverTargetAction="toggle"
              aria-label={`${t(lang, "copilot.languageLabel")}: ${currentLangItem.native}`}
              className="schemio-btn inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{currentLangItem.short}</span>
            </button>

            <div
              ref={langPopoverRef}
              id="copilot-lang-popover"
              popover="auto"
              className="schemio-lang-popover"
            >
              <div className="p-1.5">
                {LANGUAGES.map((item) => {
                  const active = lang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleLangSelect(item.code)}
                      aria-pressed={active}
                      className={`schemio-btn flex min-h-10 w-full cursor-pointer items-center justify-between gap-4 rounded-xl px-3 py-2 text-start text-[0.875rem] ${
                        active
                          ? "bg-[var(--color-accent-solid)] font-semibold text-[var(--color-text-on-accent)]"
                          : "font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
                      }`}
                    >
                      <span className="flex items-baseline gap-2">
                        <span>{item.native}</span>
                        {item.native !== item.english && (
                          <span
                            className={`text-[0.75rem] ${
                              active ? "opacity-80" : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {item.english}
                          </span>
                        )}
                      </span>
                      {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={handleThemeToggle}
            aria-label={t(
              lang,
              isDarkRendered ? "copilot.themeToLight" : "copilot.themeToDark"
            )}
            className="schemio-btn grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-heading)] hover:bg-[var(--color-bg-surface-hover)]"
          >
            {isDarkRendered ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {/* New session reset */}
          <button
            type="button"
            onClick={() => void copilot.startNewSession()}
            aria-label={t(lang, "copilot.newChat")}
            title={t(lang, "copilot.newChat")}
            className="schemio-btn grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface-hover)] hover:text-[var(--color-text-heading)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* Link to Dashboard */}
          <Link
            href="/dashboard"
            className="schemio-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-[0.75rem] font-medium text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-surface-hover)] sm:px-3"
          >
            <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">
              {t(lang, "copilot.dashboardLink")}
            </span>
          </Link>
        </div>
      </header>

      {/* Mobile two-tab segmented control (< lg) */}
      <div
        role="tablist"
        aria-label={t(lang, "tabs.label")}
        className="grid shrink-0 grid-cols-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-1.5 lg:hidden"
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
          className={`schemio-btn min-h-10 cursor-pointer rounded-xl text-[0.875rem] font-semibold transition-colors ${
            mobileTab === "chat"
              ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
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
          className={`schemio-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl text-[0.875rem] font-semibold transition-colors ${
            mobileTab === "results"
              ? "bg-[var(--color-accent-solid)] text-[var(--color-text-on-accent)]"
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

      {/* Main Split-Screen Workspace */}
      <main
        id="main-content"
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(360px,5fr)_7fr]"
      >
        <div
          id="copilot-panel-chat"
          role="tabpanel"
          aria-labelledby="copilot-tab-chat"
          className={`h-full min-h-0 lg:block ${mobileTab === "chat" ? "block" : "hidden"}`}
        >
          <ChatPane
            sessionId={copilot.sessionId}
            lang={lang}
            messages={copilot.messages}
            nextQuestion={copilot.nextQuestion}
            starterChips={copilot.starterChips}
            status={copilot.status}
            error={copilot.error}
            onSendMessage={copilot.sendMessage}
            onAnswerChip={copilot.answerChip}
            onSkipFact={copilot.skipFact}
            onRetry={copilot.retry}
            onLanguageHint={copilot.setLanguage}
            onAnnounce={setAnnouncement}
          />
        </div>

        <div
          id="copilot-panel-results"
          role="tabpanel"
          aria-labelledby="copilot-tab-results"
          className={`h-full min-h-0 lg:block ${mobileTab === "results" ? "block" : "hidden"}`}
        >
          <ResultsPane
            lang={lang}
            facts={copilot.facts}
            provenance={copilot.provenance}
            schemes={copilot.schemes}
            catalog={copilot.schemeCatalog}
            schemesLoading={copilot.schemesLoading}
            schemesError={copilot.schemesError}
            pivots={copilot.pivots}
            starterChips={copilot.starterChips}
            readyForReview={copilot.readyForReview}
            busy={copilot.status === "sending" || copilot.status === "booting"}
            onEditFact={copilot.editFact}
            onRemoveFact={copilot.removeFact}
            onStarterSelect={copilot.sendMessage}
            onReloadSchemes={copilot.reloadSchemes}
          />
        </div>
      </main>
    </div>
  );
}
