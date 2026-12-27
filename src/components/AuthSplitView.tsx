"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from "lucide-react";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { SchemioLogo } from "./SchemioLogo";

type AuthView = "signin" | "signup" | "forgot";
type SignInStep = "email" | "password";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

interface AuthSplitViewProps {
  mode: "signin" | "signup";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled. You can try again anytime.",
  google_not_configured:
    "Google sign-in is not configured yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
  google_email_unverified:
    "Your Google email address must be verified before signing in.",
  google_account_conflict:
    "This email is already linked to a different Google account.",
  google_auth_failed:
    "Could not complete Google sign-in. Please try again.",
  rate_limited:
    "Too many sign-in attempts. Please wait a minute and try again.",
};

function GoogleMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.43.34-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.77.43 3.45 1.18 4.93l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export function AuthSplitView({ mode }: AuthSplitViewProps) {
  const router = useRouter();
  const [view, setView] = useState<AuthView>(mode);
  const [step, setStep] = useState<SignInStep>("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    setView(mode);
    setStep("email");
    setErrors({});
    setSubmittedNotice(null);
    setShowPassword(false);
  }, [mode]);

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

    const params = new URLSearchParams(window.location.search);
    const errCode = params.get("error");
    if (errCode && GOOGLE_ERROR_MESSAGES[errCode]) {
      setAuthError(GOOGLE_ERROR_MESSAGES[errCode]);
      setAnnouncement(GOOGLE_ERROR_MESSAGES[errCode]);
      params.delete("error");
      const cleanQuery = params.toString();
      const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", cleanUrl);
    }

    mq.addEventListener("change", onMediaChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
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

  const switchInlineView = (next: AuthView, nextStep: SignInStep = "email") => {
    setView(next);
    setStep(nextStep);
    setErrors({});
    setSubmittedNotice(null);
    setShowPassword(false);
    setAnnouncement(
      next === "forgot"
        ? "Reset password form shown"
        : nextStep === "password"
          ? "Enter your password"
          : "Sign in form shown"
    );
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (view === "signup" && !name.trim()) {
      next.name = "Please enter your full name.";
    }

    if (view !== "signin" || step === "email") {
      if (!trimmedEmail) {
        next.email = "Please enter your email address.";
      } else if (!EMAIL_RE.test(trimmedEmail)) {
        next.email = "Enter an email address in the format you@example.com.";
      }
    }

    if (view === "signin" && step === "password" && !password) {
      next.password = "Please enter your password.";
    } else if (view === "signup") {
      if (!password) {
        next.password = "Please create a password.";
      } else if (password.length < 8) {
        next.password = "Use at least 8 characters for your password.";
      }
    }

    return next;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setSubmittedNotice(null);
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      setAnnouncement("Please check the highlighted fields and try again.");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    if (view === "signin" && step === "email") {
      setStep("password");
      setSubmittedNotice(null);
      setAnnouncement(`Continuing with ${cleanEmail}. Enter your password.`);
      window.requestAnimationFrame(() => passwordRef.current?.focus());
      return;
    }

    if (view === "signin" && step === "password") {
      setIsSubmitting(true);
      setSubmittedNotice(null);
      try {
        const res = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: { user: { id: string; email: string; name: string } } }
          | { ok: false; error?: { message?: string } }
          | null;

        if (!res.ok || !json || !json.ok) {
          const msg =
            (json && !json.ok ? json.error?.message : undefined) ??
            "Invalid email or password.";
          setErrors({ password: msg });
          setAnnouncement(msg);
          passwordRef.current?.focus();
          return;
        }

        const params = new URLSearchParams(window.location.search);
        const nextPath = sanitizeNextPath(params.get("next"), "/dashboard");
        setAnnouncement("Signed in. Redirecting to dashboard.");
        router.push(nextPath);
        router.refresh();
      } catch {
        const msg = "Network error. Please try again.";
        setErrors({ password: msg });
        setAnnouncement(msg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const notice =
      view === "signup"
        ? `Preview account ready for ${cleanEmail} — use the sign-up flow to create a real account.`
        : `Preview reset link prepared for ${cleanEmail} — email delivery will connect here.`;

    setSubmittedNotice(notice);
    setAnnouncement(notice);
  };

  const handleGoogleClick = () => {
    if (isSubmitting || isGoogleRedirecting) return;
    setErrors({});
    setAuthError(null);
    setSubmittedNotice(null);
    setIsGoogleRedirecting(true);
    const params = new URLSearchParams(window.location.search);
    const nextPath = sanitizeNextPath(params.get("next"), "/dashboard");
    const startUrl = new URL("/api/auth/google", window.location.origin);
    startUrl.searchParams.set("mode", view === "signup" ? "signup" : "signin");
    startUrl.searchParams.set("next", nextPath);
    setAnnouncement("Redirecting to Google sign-in.");
    window.location.assign(startUrl.toString());
  };

  const headingText =
    view === "signup"
      ? "Create your Schemio account"
      : view === "forgot"
        ? "Reset your password"
        : "Sign in to Schemio";

  const subtitleText =
    view === "signup"
      ? "Welcome! Enter your details to get started"
      : view === "forgot"
        ? "Enter your email to receive a reset link"
        : step === "password"
          ? "Enter your password to continue"
          : "Welcome back! Please sign in to continue";

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[var(--color-bg-auth-page)] px-5 py-12 text-[var(--color-text-primary)]">
      {/* Discreet corner Day/Night theme switcher */}
      <button
        type="button"
        onClick={handleToggleTheme}
        aria-label={
          isDarkRendered ? "Switch to day mode" : "Switch to night mode"
        }
        className="schemio-btn schemio-nav-ghost absolute right-5 top-5 grid h-10 w-10 cursor-pointer place-items-center rounded-full text-[var(--color-text-primary)]"
      >
        <span
          className="theme-toggle-icon theme-icon-to-dark"
          aria-hidden="true"
        >
          <Moon className="h-[16px] w-[16px]" strokeWidth={1.75} />
        </span>
        <span
          className="theme-toggle-icon theme-icon-to-light"
          aria-hidden="true"
        >
          <Sun className="h-[16px] w-[16px]" strokeWidth={1.75} />
        </span>
      </button>

      {/* Centralized Auth Column */}
      <main id="main-content" className="w-full max-w-[364px]">
        <div role="status" aria-live="polite" className="sr-only">
          {announcement}
        </div>

        {/* Left-aligned Brand Mark & Heading */}
        <Link
          href="/"
          aria-label="Schemio home"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-transform duration-150 active:scale-95"
        >
          <SchemioLogo className="h-[26px] w-[26px]" />
        </Link>

        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-4 text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)] outline-none"
        >
          {headingText}
        </h1>
        <p className="mt-1 text-[0.875rem] text-[var(--color-text-secondary)]">
          {subtitleText}
        </p>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="mt-6">
          {/* Sign-In Step 1: Email only */}
          {view === "signin" && step === "email" && (
            <>
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-2 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Email address
                </label>
                <input
                  ref={emailRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) {
                      setErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  aria-invalid={errors.email ? "true" : "false"}
                  aria-describedby={
                    errors.email ? "auth-email-error" : undefined
                  }
                  placeholder="Enter your email address"
                  className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                    errors.email ? "auth-input-invalid" : ""
                  }`}
                />
                {errors.email && (
                  <p
                    id="auth-email-error"
                    className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    {errors.email}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="schemio-btn schemio-btn-primary mt-5 h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)]"
              >
                Continue
              </button>

              <button
                type="button"
                disabled={isSubmitting || isGoogleRedirecting}
                onClick={handleGoogleClick}
                className="schemio-btn mt-3 flex h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[var(--color-bg-auth-pill)] text-[0.875rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-auth-pill-hover)] disabled:cursor-not-allowed disabled:opacity-70"
              >
                <GoogleMark />
                <span>
                  {isGoogleRedirecting ? "Redirecting…" : "Continue with Google"}
                </span>
              </button>
            </>
          )}

          {/* Sign-In Step 2: Password */}
          {view === "signin" && step === "password" && (
            <>
              <input
                type="email"
                name="email"
                autoComplete="username"
                value={email}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />
              <div className="mb-4 flex items-center justify-between gap-2 rounded-full bg-[var(--color-bg-auth-pill)] px-4 py-2.5 text-[0.875rem]">
                <span className="truncate font-medium text-[var(--color-text-heading)]">
                  {email.trim()}
                </span>
                <button
                  type="button"
                  onClick={() => switchInlineView("signin", "email")}
                  className="shrink-0 cursor-pointer text-[0.8125rem] font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                >
                  Change
                </button>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchInlineView("forgot")}
                    className="cursor-pointer text-[0.8125rem] font-medium text-[var(--color-text-secondary)] underline-offset-4 hover:text-[var(--color-text-heading)] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    ref={passwordRef}
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password) {
                        setErrors((prev) => ({ ...prev, password: undefined }));
                      }
                    }}
                    aria-invalid={errors.password ? "true" : "false"}
                    aria-describedby={
                      errors.password ? "auth-password-error" : undefined
                    }
                    placeholder="Enter your password"
                    className={`auth-input h-[46px] w-full rounded-full py-2.5 pl-4 pr-12 text-[1rem] ${
                      errors.password ? "auth-input-invalid" : ""
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="schemio-btn absolute right-1 top-1/2 flex min-h-10 min-w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                  >
                    {showPassword ? (
                      <Eye
                        className="h-[17px] w-[17px]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <EyeOff
                        className="h-[17px] w-[17px]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p
                    id="auth-password-error"
                    className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    {errors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="schemio-btn schemio-btn-primary mt-5 h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSubmitting ? "Signing in…" : "Sign in"}
              </button>
            </>
          )}

          {/* Sign-Up Form */}
          {view === "signup" && (
            <>
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-2 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Full name
                  </label>
                  <input
                    ref={nameRef}
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errors.name) {
                        setErrors((prev) => ({ ...prev, name: undefined }));
                      }
                    }}
                    aria-invalid={errors.name ? "true" : "false"}
                    aria-describedby={
                      errors.name ? "auth-name-error" : undefined
                    }
                    placeholder="Enter your full name"
                    className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                      errors.name ? "auth-input-invalid" : ""
                    }`}
                  />
                  {errors.name && (
                    <p
                      id="auth-name-error"
                      className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                    >
                      {errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-2 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Email address
                  </label>
                  <input
                    ref={emailRef}
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    autoCapitalize="none"
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errors.email) {
                        setErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    aria-invalid={errors.email ? "true" : "false"}
                    aria-describedby={
                      errors.email ? "auth-email-error" : undefined
                    }
                    placeholder="Enter your email address"
                    className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                      errors.email ? "auth-input-invalid" : ""
                    }`}
                  />
                  {errors.email && (
                    <p
                      id="auth-email-error"
                      className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                    >
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-2 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      ref={passwordRef}
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      enterKeyHint="done"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.password) {
                          setErrors((prev) => ({
                            ...prev,
                            password: undefined,
                          }));
                        }
                      }}
                      aria-invalid={errors.password ? "true" : "false"}
                      aria-describedby={
                        errors.password ? "auth-password-error" : undefined
                      }
                      placeholder="Create a password (8+ characters)"
                      className={`auth-input h-[46px] w-full rounded-full py-2.5 pl-4 pr-12 text-[1rem] ${
                        errors.password ? "auth-input-invalid" : ""
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="schemio-btn absolute right-1 top-1/2 flex min-h-10 min-w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                    >
                      {showPassword ? (
                        <Eye
                          className="h-[17px] w-[17px]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <EyeOff
                          className="h-[17px] w-[17px]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </div>
                  {errors.password && (
                    <p
                      id="auth-password-error"
                      className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                    >
                      {errors.password}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="schemio-btn schemio-btn-primary mt-5 h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)]"
              >
                Create account
              </button>

              <button
                type="button"
                disabled={isSubmitting || isGoogleRedirecting}
                onClick={handleGoogleClick}
                className="schemio-btn mt-3 flex h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[var(--color-bg-auth-pill)] text-[0.875rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-auth-pill-hover)] disabled:cursor-not-allowed disabled:opacity-70"
              >
                <GoogleMark />
                <span>
                  {isGoogleRedirecting ? "Redirecting…" : "Continue with Google"}
                </span>
              </button>
            </>
          )}

          {/* Forgot Password Form */}
          {view === "forgot" && (
            <>
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-2 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Email address
                </label>
                <input
                  ref={emailRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="done"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) {
                      setErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  aria-invalid={errors.email ? "true" : "false"}
                  aria-describedby={
                    errors.email ? "auth-email-error" : undefined
                  }
                  placeholder="Enter your email address"
                  className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                    errors.email ? "auth-input-invalid" : ""
                  }`}
                />
                {errors.email && (
                  <p
                    id="auth-email-error"
                    className="mt-1.5 px-2 text-[0.8125rem] font-medium text-[var(--color-text-error)]"
                  >
                    {errors.email}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="schemio-btn schemio-btn-primary mt-5 h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)]"
              >
                Send reset link
              </button>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => switchInlineView("signin", "email")}
                  className="cursor-pointer text-[0.8125rem] font-medium text-[var(--color-text-secondary)] underline-offset-4 hover:text-[var(--color-text-heading)] hover:underline"
                >
                  Back to sign in
                </button>
              </div>
            </>
          )}
        </form>

        {/* OAuth / Auth Error Notice */}
        {authError && (
          <p
            role="alert"
            className="mt-4 rounded-2xl border border-[var(--color-text-error)]/30 bg-[var(--color-text-error)]/10 px-4 py-3 text-center text-[0.8125rem] font-medium leading-[1.45] text-[var(--color-text-error)]"
          >
            {authError}
          </p>
        )}

        {/* Preview Status Notice */}
        {submittedNotice && (
          <div className="mt-5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-auth-pill)] p-4 text-center text-[0.8125rem] leading-[1.5] text-[var(--color-text-primary)]">
            <p>{submittedNotice}</p>
            <Link
              href="/dashboard"
              className="mt-2.5 inline-flex items-center gap-1 font-semibold text-[var(--color-text-heading)] underline-offset-4 hover:underline"
            >
              <span>Open dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        {/* Account Switch Line */}
        {view !== "forgot" && (
          <p className="mt-5 text-center text-[0.8125rem] text-[var(--color-text-secondary)]">
            {view === "signin" ? (
              <>
                Don&apos;t have an account?{" "}
                <Link
                  href="/signup"
                  className="font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                >
                  Sign up
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link
                  href="/signin"
                  className="font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>
              </>
            )}
          </p>
        )}

        {/* Understated Footer Row */}
        <footer className="mt-8 flex items-center justify-between text-[0.75rem] text-[var(--color-text-secondary)]/85">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
            <span>Secured by Schemio</span>
          </span>
          <div className="flex items-center gap-3.5">
            <a
              href="#privacy"
              onClick={(e) => e.preventDefault()}
              className="text-inherit no-underline hover:text-[var(--color-text-heading)]"
            >
              Privacy
            </a>
            <a
              href="#terms"
              onClick={(e) => e.preventDefault()}
              className="text-inherit no-underline hover:text-[var(--color-text-heading)]"
            >
              Terms
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}
