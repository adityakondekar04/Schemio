"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Loader2,
  MessageCircle,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { SchemioLogo } from "@/components/SchemioLogo";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import type { AlertLanguage } from "@/lib/whatsapp/templates";

interface NotificationLogRow {
  id: string;
  schemeSlug: string;
  schemeName: string;
  schemeVersion: number;
  maskedPhone: string;
  language: string;
  subscriptionActive: boolean;
  channel: "sms" | "whatsapp" | string;
  status: string;
  provider: string;
  providerMessageId: string | null;
  checklistToken: string | null;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
}

type ChannelChoice = "sms" | "whatsapp" | "both";

interface AlertsClientProps {
  planToken: string | null;
  planLanguage: AlertLanguage;
  initialPhone?: string;
  smsProviderMode: "mock" | "twilio";
  providerMode: "mock" | "twilio";
  sandboxJoinUrl: string;
  sandboxJoinCode: string | null;
  showDemoTrigger: boolean;
}

const LANG_OPTIONS: { code: AlertLanguage; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिंदी" },
  { code: "mr", label: "मराठी" },
];

const DEMO_SCHEME_SLUG = "demo-mh-pwd-skill-grant";

function StatusBadge({ status }: { status: string }) {
  if (status === "delivered" || status === "read" || status === "sent") {
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--color-badge-eligible-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold capitalize text-[var(--color-badge-eligible-text)]">
        {status}
      </span>
    );
  }
  if (status === "simulated" || status === "queued" || status === "pending") {
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--color-badge-warn-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold capitalize text-[var(--color-badge-warn-text)]">
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--color-text-error)]/12 px-2.5 py-0.5 text-[0.75rem] font-semibold capitalize text-[var(--color-text-error)]">
      {status}
    </span>
  );
}

export function AlertsClient({
  planToken,
  planLanguage,
  initialPhone = "",
  smsProviderMode,
  providerMode,
  sandboxJoinUrl,
  sandboxJoinCode,
  showDemoTrigger,
}: AlertsClientProps) {
  const [phone, setPhone] = useState(initialPhone);
  const [channelChoice, setChannelChoice] = useState<ChannelChoice>("sms");
  const [language, setLanguage] = useState<AlertLanguage>(planLanguage);
  // Explicitly unchecked by default per privacy guardrails
  const [consent, setConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const [subscribed, setSubscribed] = useState<{
    maskedPhone: string;
    channels?: string[];
    welcomeMessageStatus: string;
    retryHint?: string;
    provider: string;
  } | null>(null);

  const includesWhatsApp =
    channelChoice === "whatsapp" || channelChoice === "both";
  const activeChannelMode =
    channelChoice === "sms" ? smsProviderMode : providerMode;

  // Admin / Demo launch state (shown only when NEXT_PUBLIC_SHOW_DEMO_TRIGGER=1)
  const [adminSecret, setAdminSecret] = useState("");
  const [isTriggering, setIsTriggering] = useState(false);
  const [triggerError, setTriggerError] = useState<string | null>(null);
  const [triggerSummary, setTriggerSummary] = useState<{
    schemePublished: boolean;
    subscribersEvaluated: number;
    eligibleMatched: number;
    sentCount: number;
    skippedDuplicateCount: number;
    failedCount: number;
  } | null>(null);
  const [logs, setLogs] = useState<NotificationLogRow[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollStopRef = useRef<number | null>(null);

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);
  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const initial = readStoredTheme();
    setThemePref(initial);
    applyColorSchemeMeta(initial);
    const onMediaChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onMediaChange);
    return () => {
      mq.removeEventListener("change", onMediaChange);
      if (pollTimerRef.current !== null) window.clearInterval(pollTimerRef.current);
      if (pollStopRef.current !== null) window.clearTimeout(pollStopRef.current);
    };
  }, []);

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

  const handleSubscribe = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!planToken || isSubmitting) return;
    setFormError(null);

    if (!phone.trim()) {
      const msg = "Enter your mobile phone number.";
      setFormError(msg);
      setAnnouncement(msg);
      return;
    }

    if (!consent) {
      const msg = "Please check the consent box to enable scheme alerts.";
      setFormError(msg);
      setAnnouncement(msg);
      return;
    }

    const channels =
      channelChoice === "both"
        ? (["sms", "whatsapp"] as const)
        : ([channelChoice] as const);

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planToken,
          phone: phone.trim(),
          language,
          channels,
          consent: true,
        }),
      });

      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              maskedPhone: string;
              channels?: string[];
              welcomeMessageStatus: string;
              retryHint?: string;
              provider: string;
            };
          }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        const msg =
          (json && !json.ok ? json.error?.message : undefined) ??
          "Could not enable alerts. Please try again.";
        setFormError(msg);
        setAnnouncement(msg);
        return;
      }

      setSubscribed(json.data);
      setAnnouncement(
        `Alerts enabled for ${json.data.maskedPhone}. Reply STOP anytime to pause.`
      );
    } catch {
      const msg = "Network error. Please try again.";
      setFormError(msg);
      setAnnouncement(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const fetchLogs = useCallback(async (secret: string) => {
    setIsLoadingLogs(true);
    try {
      const res = await fetch("/api/alerts/logs?limit=20", {
        cache: "no-store",
        headers: secret.trim() ? { "x-admin-secret": secret.trim() } : {},
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { notifications: NotificationLogRow[] } }
        | null;
      if (res.ok && json?.ok) {
        setLogs(json.data.notifications);
      }
    } finally {
      setIsLoadingLogs(false);
    }
  }, []);

  const startLogPolling = useCallback(
    (secret: string) => {
      if (pollTimerRef.current !== null) window.clearInterval(pollTimerRef.current);
      if (pollStopRef.current !== null) window.clearTimeout(pollStopRef.current);
      void fetchLogs(secret);
      pollTimerRef.current = window.setInterval(() => {
        void fetchLogs(secret);
      }, 3_000);
      pollStopRef.current = window.setTimeout(() => {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      }, 30_000);
    },
    [fetchLogs]
  );

  const handleTriggerDemo = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isTriggering) return;
    setTriggerError(null);

    if (!adminSecret.trim()) {
      setTriggerError("Enter the admin trigger secret.");
      return;
    }

    setIsTriggering(true);
    try {
      const res = await fetch("/api/alerts/trigger", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": adminSecret.trim(),
        },
        body: JSON.stringify({ schemeSlug: DEMO_SCHEME_SLUG }),
      });

      const json = (await res.json().catch(() => null)) as
        | {
            ok: true;
            data: {
              schemePublished: boolean;
              subscribersEvaluated: number;
              eligibleMatched: number;
              sentCount: number;
              skippedDuplicateCount: number;
              failedCount: number;
            };
          }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        setTriggerError(
          (json && !json.ok ? json.error?.message : undefined) ??
            "Demo trigger failed."
        );
        return;
      }

      setTriggerSummary(json.data);
      setAnnouncement(
        `Demo launch matched ${json.data.eligibleMatched} eligible subscribers and sent ${json.data.sentCount} alerts.`
      );
      startLogPolling(adminSecret);
    } catch {
      setTriggerError("Network error while triggering demo scheme.");
    } finally {
      setIsTriggering(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[var(--color-bg-dash-canvas)] px-4 py-5 text-[var(--color-text-primary)] sm:px-6 sm:py-8">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Header */}
      <header className="mx-auto flex w-full max-w-[920px] items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="schemio-btn inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] text-[var(--color-text-primary)] no-underline hover:bg-[var(--color-bg-surface-hover)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[var(--color-text-heading)] no-underline"
          >
            <SchemioLogo className="h-[24px] w-[24px]" />
            <span className="text-[1.0625rem] font-semibold tracking-[-0.025em]">
              Schemio
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          {activeChannelMode === "mock" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-badge-warn-bg)] px-3 py-1 text-[0.75rem] font-semibold text-[var(--color-badge-warn-text)]">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Mock mode</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={isDarkRendered ? "Switch to day mode" : "Switch to night mode"}
            className="schemio-btn grid h-10 w-10 cursor-pointer place-items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
          >
            <span className="theme-toggle-icon theme-icon-to-dark" aria-hidden="true">
              <Moon className="h-[16px] w-[16px]" strokeWidth={1.75} />
            </span>
            <span className="theme-toggle-icon theme-icon-to-light" aria-hidden="true">
              <Sun className="h-[16px] w-[16px]" strokeWidth={1.75} />
            </span>
          </button>
        </div>
      </header>

      <main id="main-content" className="mx-auto mt-6 w-full max-w-[920px] space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[var(--color-accent-solid)]">
            <Bell className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
            <h1 className="text-[1.5rem] font-semibold tracking-[-0.025em] text-[var(--color-text-heading)]">
              Proactive SMS &amp; scheme alerts
            </h1>
          </div>
          <p className="max-w-[60ch] text-[0.9375rem] leading-[1.55] text-[var(--color-text-secondary)]">
            Get a localized SMS (or WhatsApp) ping with your verified checklist
            link whenever a new scheme deterministically matches your approved
            profile.
          </p>
        </div>

        {/* Missing Plan Gate */}
        {!planToken ? (
          <section className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)] sm:p-8">
            <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]">
              Approve your plan first
            </h2>
            <p className="mt-2 max-w-[54ch] text-[0.875rem] leading-[1.55] text-[var(--color-text-secondary)]">
              Schemio only sends alerts using human-verified facts — never
              unconfirmed chat guesses. Finish your Co-Pilot review to get your
              verified plan link, then enable WhatsApp alerts from there.
            </p>
            <Link
              href="/copilot"
              className="schemio-btn schemio-btn-primary mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-6 text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] no-underline"
            >
              <span>Open Co-Pilot</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        ) : (
          <div
            className={
              includesWhatsApp
                ? "grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"
                : "mx-auto max-w-[620px]"
            }
          >
            {/* Step A — Join Twilio Sandbox (only when WhatsApp is selected) */}
            {includesWhatsApp && (
              <section
                aria-labelledby="sandbox-step-title"
                className="flex flex-col justify-between rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
              >
              <div>
                <span className="inline-flex rounded-full bg-[var(--color-bg-auth-pill)] px-3 py-1 text-[0.75rem] font-semibold text-[var(--color-text-heading)]">
                  Step 1 · One-time join
                </span>
                <h2
                  id="sandbox-step-title"
                  className="mt-3 text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
                >
                  Join the Twilio WhatsApp Sandbox
                </h2>
                <p className="mt-1.5 text-[0.875rem] leading-[1.5] text-[var(--color-text-secondary)]">
                  Each phone joins the Twilio Sandbox once. Scan the QR code or
                  tap the button below to send the join phrase.
                </p>

                <div className="mt-5 flex justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-white p-4">
                  <QRCodeSVG
                    value={sandboxJoinUrl}
                    size={164}
                    level="M"
                    title="QR code to join Schemio Twilio WhatsApp Sandbox"
                  />
                </div>

                {sandboxJoinCode && (
                  <p className="mt-3 text-center text-[0.8125rem] text-[var(--color-text-secondary)]">
                    Join phrase:{" "}
                    <code className="rounded-md bg-[var(--color-bg-auth-pill)] px-2 py-0.5 font-mono text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                      {sandboxJoinCode}
                    </code>
                  </p>
                )}
              </div>

              <a
                href={sandboxJoinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="schemio-btn mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-auth-pill)] text-[0.875rem] font-semibold text-[var(--color-text-heading)] no-underline hover:bg-[var(--color-bg-auth-pill-hover)]"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Open WhatsApp Sandbox</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
              </a>
            </section>
            )}

            {/* Step B — Explicit Consent Opt-In Form */}
            <section
              aria-labelledby="subscribe-step-title"
              className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
            >
              <span className="inline-flex rounded-full bg-[var(--color-bg-auth-pill)] px-3 py-1 text-[0.75rem] font-semibold text-[var(--color-text-heading)]">
                {includesWhatsApp ? "Step 2 · Opt-in with consent" : "Opt-in with consent"}
              </span>
              <h2
                id="subscribe-step-title"
                className="mt-3 text-[1.125rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
              >
                Enable verified alerts
              </h2>
              <p className="mt-1.5 text-[0.875rem] leading-[1.5] text-[var(--color-text-secondary)]">
                Only confirmed <strong className="font-semibold text-[var(--color-text-heading)]">ELIGIBLE</strong>{" "}
                scheme matches trigger a message — never guesses or missing-info
                items.
              </p>

              <form onSubmit={handleSubscribe} noValidate className="mt-5 space-y-4">
                <fieldset>
                  <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                    Notification channel
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "sms" as const, label: "SMS" },
                        { id: "whatsapp" as const, label: "WhatsApp" },
                        { id: "both" as const, label: "Both" },
                      ] as const
                    ).map((opt) => {
                      const selected = channelChoice === opt.id;
                      return (
                        <label
                          key={opt.id}
                          data-selected={selected ? "true" : "false"}
                          className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium"
                        >
                          <input
                            type="radio"
                            name="alert-channel"
                            value={opt.id}
                            checked={selected}
                            onChange={() => setChannelChoice(opt.id)}
                            className="sr-only"
                          />
                          {selected && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                              aria-hidden="true"
                            />
                          )}
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div>
                  <label
                    htmlFor="alerts-phone"
                    className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Mobile number
                  </label>
                  <input
                    id="alerts-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="+91 98765 43210"
                    className="auth-input h-11 w-full rounded-full px-4 text-[1rem]"
                  />
                </div>

                <fieldset>
                  <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                    Alert language
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {LANG_OPTIONS.map((opt) => {
                      const selected = language === opt.code;
                      return (
                        <label
                          key={opt.code}
                          data-selected={selected ? "true" : "false"}
                          className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium"
                        >
                          <input
                            type="radio"
                            name="alert-language"
                            value={opt.code}
                            checked={selected}
                            onChange={() => setLanguage(opt.code)}
                            className="sr-only"
                          />
                          {selected && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                              aria-hidden="true"
                            />
                          )}
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-canvas)]/70 p-3.5 text-[0.8125rem] leading-[1.45] text-[var(--color-text-primary)]">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      if (formError) setFormError(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--color-accent-solid)]"
                  />
                  <span>
                    Send me{" "}
                    {channelChoice === "sms"
                      ? "SMS"
                      : channelChoice === "whatsapp"
                        ? "WhatsApp"
                        : "SMS & WhatsApp"}{" "}
                    alerts for schemes I verifiably qualify for. I can reply{" "}
                    <strong>STOP</strong> anytime to pause.
                  </span>
                </label>

                {formError && (
                  <p
                    role="alert"
                    className="flex items-center gap-2 rounded-xl bg-[var(--color-text-error)]/10 px-3.5 py-2.5 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="schemio-btn schemio-btn-primary flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] text-[0.875rem] font-semibold text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Enabling alerts…</span>
                    </>
                  ) : (
                    <span>
                      {channelChoice === "sms"
                        ? "Enable SMS alerts"
                        : channelChoice === "whatsapp"
                          ? "Enable WhatsApp alerts"
                          : "Enable SMS & WhatsApp alerts"}
                    </span>
                  )}
                </button>
              </form>

              {subscribed && (
                <div className="mt-4 space-y-1.5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-badge-eligible-bg)] p-4 text-[0.8125rem] text-[var(--color-badge-eligible-text)]">
                  <p className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Alerts on for {subscribed.maskedPhone} · Reply STOP to pause
                    </span>
                  </p>
                  <p className="opacity-90">
                    Welcome status: <strong className="capitalize">{subscribed.welcomeMessageStatus}</strong>{" "}
                    ({subscribed.provider} provider)
                  </p>
                  {subscribed.retryHint && (
                    <p className="text-[var(--color-badge-warn-text)]">{subscribed.retryHint}</p>
                  )}
                </div>
              )}

              <p className="mt-4 flex items-center gap-1.5 text-[0.75rem] text-[var(--color-text-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>
                  Phone numbers are masked in logs. Only minimal eligibility
                  facts are stored.
                </span>
              </p>
            </section>
          </div>
        )}

        {/* Optional Demo / Admin Trigger Panel (only when NEXT_PUBLIC_SHOW_DEMO_TRIGGER=1) */}
        {showDemoTrigger && (
          <section
            aria-labelledby="demo-trigger-heading"
            className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-dash-card)] p-6 shadow-[var(--shadow-dash-surface)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[var(--color-badge-warn-bg)] px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-[0.04em] text-[var(--color-badge-warn-text)]">
                  DEMO
                </span>
                <h2
                  id="demo-trigger-heading"
                  className="text-[1.0625rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)]"
                >
                  Simulate new scheme launch
                </h2>
              </div>

              {adminSecret.trim() && (
                <button
                  type="button"
                  onClick={() => void fetchLogs(adminSecret)}
                  className="schemio-btn inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] px-3 text-[0.75rem] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-surface-hover)]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingLogs ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Refresh logs</span>
                </button>
              )}
            </div>

            <p className="mt-1.5 text-[0.8125rem] text-[var(--color-text-secondary)]">
              Publishes the fictional fixture{" "}
              <code className="rounded bg-[var(--color-bg-auth-pill)] px-1.5 py-0.5 font-mono text-[0.75rem]">
                {DEMO_SCHEME_SLUG}
              </code>{" "}
              and runs the deterministic matcher across active subscribers.
            </p>

            <form
              onSubmit={handleTriggerDemo}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <label htmlFor="admin-secret-input" className="sr-only">
                Admin trigger secret
              </label>
              <input
                id="admin-secret-input"
                type="password"
                autoComplete="off"
                value={adminSecret}
                onChange={(e) => setAdminSecret(e.target.value)}
                placeholder="Admin trigger secret (x-admin-secret)"
                className="auth-input h-10 flex-1 rounded-full px-4 text-[0.875rem]"
              />
              <button
                type="submit"
                disabled={isTriggering}
                className="schemio-btn schemio-btn-primary inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] px-5 text-[0.8125rem] font-semibold text-[var(--color-text-on-accent)] disabled:opacity-70"
              >
                {isTriggering ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Running matcher…</span>
                  </>
                ) : (
                  <span>Trigger demo launch</span>
                )}
              </button>
            </form>

            {triggerError && (
              <p
                role="alert"
                className="mt-3 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
              >
                {triggerError}
              </p>
            )}

            {triggerSummary && (
              <div className="mt-4 flex flex-wrap gap-2 text-[0.75rem] font-medium">
                <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-3 py-1">
                  Evaluated: {triggerSummary.subscribersEvaluated}
                </span>
                <span className="rounded-full bg-[var(--color-badge-eligible-bg)] px-3 py-1 text-[var(--color-badge-eligible-text)]">
                  Eligible: {triggerSummary.eligibleMatched}
                </span>
                <span className="rounded-full bg-[var(--color-badge-eligible-bg)] px-3 py-1 text-[var(--color-badge-eligible-text)]">
                  Sent/Simulated: {triggerSummary.sentCount}
                </span>
                <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-3 py-1">
                  Duplicates skipped: {triggerSummary.skippedDuplicateCount}
                </span>
                {triggerSummary.failedCount > 0 && (
                  <span className="rounded-full bg-[var(--color-text-error)]/12 px-3 py-1 text-[var(--color-text-error)]">
                    Failed: {triggerSummary.failedCount}
                  </span>
                )}
              </div>
            )}

            {logs.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--color-border-subtle)]">
                <table className="w-full min-w-[540px] border-collapse text-start text-[0.8125rem]">
                  <thead className="bg-[var(--color-bg-dash-canvas)] text-[0.75rem] text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Recipient</th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Channel</th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Scheme</th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Lang</th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Status</th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">Plan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]/70">
                    {logs.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3.5 py-2.5 font-mono text-[0.75rem]">
                          {row.maskedPhone}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="inline-flex rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5 text-[0.75rem] font-semibold uppercase text-[var(--color-text-heading)]">
                            {row.channel === "sms" ? "SMS" : "WhatsApp"}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5">{row.schemeName}</td>
                        <td className="px-3.5 py-2.5 uppercase">{row.language}</td>
                        <td className="px-3.5 py-2.5">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-3.5 py-2.5">
                          {row.checklistToken ? (
                            <Link
                              href={`/plan/${encodeURIComponent(row.checklistToken)}`}
                              className="font-medium text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                            >
                              Open
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
