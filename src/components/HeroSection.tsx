"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Globe, Moon, Sun } from "lucide-react";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { BotanicalHeroBackdrop } from "./BotanicalHeroBackdrop";
import { HeroChatbox, type HeroLanguage } from "./HeroChatbox";
import { SchemioLogo } from "./SchemioLogo";

interface HeroCopy {
  langLabel: string;
  headlineLine1: string;
  headlineLine2: string;
  subtitle: string;
  navCta: string;
  switchToDark: string;
  switchToLight: string;
  languageTriggerLabel: string;
  navLinks: { shortLabel: string; href: string }[];
}

const HERO_COPY: Record<HeroLanguage, HeroCopy> = {
  en: {
    langLabel: "English",
    headlineLine1: "Find your schemes.",
    headlineLine2: "Verified in minutes.",
    subtitle:
      "Official rules, exact citations, and your ordered document checklist.",
    navCta: "Get started",
    switchToDark: "Switch to night mode",
    switchToLight: "Switch to day mode",
    languageTriggerLabel: "Change language",
    navLinks: [
      { shortLabel: "Co-Pilot", href: "/copilot" },
      { shortLabel: "Action Plan", href: "/dashboard" },
      { shortLabel: "Alerts", href: "/alerts" },
      { shortLabel: "Sandbox", href: "/evaluate" },
    ],
  },
  hi: {
    langLabel: "हिंदी",
    headlineLine1: "अपनी योजनाएं जानें।",
    headlineLine2: "मिनटों में सत्यापित।",
    subtitle:
      "आधिकारिक नियम, सटीक प्रमाण और दस्तावेज़ों की क्रमबद्ध सूची।",
    navCta: "शुरू करें",
    switchToDark: "रात्रि मोड चालू करें",
    switchToLight: "दिन मोड चालू करें",
    languageTriggerLabel: "भाषा बदलें",
    navLinks: [
      { shortLabel: "सह-सलाहकार", href: "/copilot" },
      { shortLabel: "कार्ययोजना", href: "/dashboard" },
      { shortLabel: "अलर्ट", href: "/alerts" },
      { shortLabel: "सैंडबॉक्स", href: "/evaluate" },
    ],
  },
  mr: {
    langLabel: "मराठी",
    headlineLine1: "तुमच्या योजना शोधा.",
    headlineLine2: "मिनिटांत तपासलेल्या.",
    subtitle:
      "अधिकृत नियम, अचूक पुरावे आणि कागदपत्रांची क्रमबद्ध यादी.",
    navCta: "सुरू करा",
    switchToDark: "रात्र मोड सुरू करा",
    switchToLight: "दिवस मोड सुरू करा",
    languageTriggerLabel: "भाषा बदला",
    navLinks: [
      { shortLabel: "सह-सल्लागार", href: "/copilot" },
      { shortLabel: "कृती आराखडा", href: "/dashboard" },
      { shortLabel: "अलर्ट", href: "/alerts" },
      { shortLabel: "चाचणी", href: "/evaluate" },
    ],
  },
};

const LANGUAGES: {
  code: HeroLanguage;
  short: string;
  native: string;
  english: string;
}[] = [
  { code: "en", short: "EN", native: "English", english: "English" },
  { code: "hi", short: "हिं", native: "हिंदी", english: "Hindi" },
  { code: "mr", short: "मरा", native: "मराठी", english: "Marathi" },
];

export function HeroSection() {
  const [lang, setLang] = useState<HeroLanguage>("en");
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const langMenuRef = useRef<HTMLDivElement>(null);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const copy = HERO_COPY[lang];
  const currentLangItem =
    LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("schemio-lang");
      if (stored === "en" || stored === "hi" || stored === "mr") {
        setLang(stored);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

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
      mq.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const toggleDayNight = () => {
    toggleThemeWithTransition(
      isDarkRendered,
      systemDark,
      activeTransitionRef,
      (nextPref, target) => {
        setThemePref(nextPref);
        setStatusAnnouncement(
          target === "dark" ? "Switched to night mode" : "Switched to day mode"
        );
      }
    );
  };

  const handleLanguageChange = (nextLang: HeroLanguage) => {
    setLang(nextLang);
    setLangMenuOpen(false);
    try {
      window.localStorage.setItem("schemio-lang", nextLang);
    } catch {
      // Ignore storage errors
    }
    setStatusAnnouncement(
      `Language changed to ${HERO_COPY[nextLang].langLabel}`
    );
  };

  return (
    <section
      aria-label="Schemio introduction"
      className="relative flex h-[100dvh] min-h-[620px] w-full flex-col overflow-hidden"
    >
      {/* Living Day & Night Painterly Botanical Landscape */}
      <BotanicalHeroBackdrop />

      {/* Polite Screen-Reader Live Region */}
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Clean Dead-Center 3-Column Editorial Navbar */}
      <header className="relative z-20 mx-auto grid h-16 w-full max-w-[1280px] grid-cols-[1fr_auto] items-center px-5 sm:px-8 lg:grid-cols-[1fr_auto_1fr]">
        {/* Column 1 (Left): Brand */}
        <div className="justify-self-start">
          <a
            href="#"
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full pe-2 text-[var(--color-text-heading)] no-underline"
          >
            <SchemioLogo className="h-[26px] w-[26px] shrink-0" />
            <span className="text-[1.125rem] font-semibold tracking-[-0.025em]">
              Schemio
            </span>
          </a>
        </div>

        {/* Column 2 (True Viewport Center): 4 Clean Sentence-Case Links */}
        <nav
          aria-label="Primary"
          className="hidden items-center justify-center gap-7 justify-self-center lg:flex"
        >
          {copy.navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="schemio-nav-link inline-flex min-h-10 items-center whitespace-nowrap text-[0.875rem] font-medium text-[var(--color-text-secondary)] no-underline transition-colors"
            >
              {link.shortLabel}
            </Link>
          ))}
        </nav>

        {/* Column 3 (Right): Globe Language Popover + Smooth Day/Night Toggle + Clean Action */}
        <div className="flex shrink-0 items-center gap-1 justify-self-end sm:gap-2">
          {/* Rock-solid React Language Dropdown (matches /copilot) */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={langMenuOpen}
              onClick={() => setLangMenuOpen((prev) => !prev)}
              aria-label={`${copy.languageTriggerLabel}: ${currentLangItem.native}`}
              className="schemio-btn schemio-nav-ghost inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-medium text-[var(--color-text-primary)]"
            >
              <Globe
                className="h-[16px] w-[16px] shrink-0 opacity-85"
                strokeWidth={1.75}
                aria-hidden="true"
              />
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
                      onClick={() => handleLanguageChange(item.code)}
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
                              active
                                ? "opacity-80"
                                : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {item.english}
                          </span>
                        )}
                      </span>
                      {active && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Smooth Day / Night Switcher (View Transitions API + CSS fallback) */}
          <button
            type="button"
            onClick={toggleDayNight}
            aria-label={isDarkRendered ? copy.switchToLight : copy.switchToDark}
            className="schemio-btn schemio-nav-ghost grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--color-text-primary)]"
          >
            <span
              className="theme-toggle-icon theme-icon-to-dark"
              aria-hidden="true"
            >
              <Moon className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />
            </span>
            <span
              className="theme-toggle-icon theme-icon-to-light"
              aria-hidden="true"
            >
              <Sun className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />
            </span>
          </button>

          {/* Clean Right Action Link ("Get started ›") */}
          <Link
            href="/signin"
            className="schemio-nav-link inline-flex min-h-10 shrink-0 items-center gap-0.5 whitespace-nowrap ps-1.5 text-[0.875rem] font-medium text-[var(--color-text-heading)] no-underline"
          >
            <span>{copy.navCta}</span>
            <ChevronRight
              className="h-4 w-4 shrink-0 opacity-75"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Link>
        </div>
      </header>

      {/* Centered Hero Block */}
      <main
        id="main-content"
        className={`relative z-10 mx-auto flex w-full max-w-[760px] flex-1 flex-col items-center justify-center px-5 pb-[16svh] pt-2 text-center transition-[opacity,transform] duration-200 ease-[var(--ease-out)] sm:px-8 sm:pb-[19svh] ${
          navigating ? "pointer-events-none -translate-y-2 opacity-0" : ""
        }`}
      >
        {/* Crisp 2-Line Headline */}
        <h1 className="hero-reveal hero-reveal-1 text-[clamp(2.35rem,5vw,3.95rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[var(--color-text-heading)]">
          <span className="block">{copy.headlineLine1}</span>
          <span className="block text-[var(--color-text-heading-muted)]">
            {copy.headlineLine2}
          </span>
        </h1>

        {/* Compact 1-Line Subtitle */}
        <p className="hero-reveal hero-reveal-2 mt-3.5 max-w-[44ch] text-pretty text-[0.9375rem] font-normal leading-[1.5] text-[var(--color-text-secondary)] sm:mt-4 sm:text-[1.03125rem]">
          {copy.subtitle}
        </p>

        {/* Rare UI PromptBox with Audio Mic */}
        <HeroChatbox
          lang={lang}
          onAnnounce={setStatusAnnouncement}
          onNavigating={() => setNavigating(true)}
        />
      </main>
    </section>
  );
}
