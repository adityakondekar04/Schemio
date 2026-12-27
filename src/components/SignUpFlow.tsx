"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  Home,
  IndianRupee,
  Lock,
  MapPin,
  Moon,
  Sprout,
  Store,
  Sun,
  User,
} from "lucide-react";
import {
  applyColorSchemeMeta,
  readStoredTheme,
  toggleThemeWithTransition,
  type ThemePreference,
} from "@/lib/theme";
import { normalizeE164 } from "@/lib/whatsapp/phone";
import { PersonalizedSelect, type SelectOption } from "./PersonalizedSelect";
import { SchemioLogo } from "./SchemioLogo";

type SignUpStep = 1 | 2 | 3 | "done";
type PreferredLang = "en" | "hi" | "mr";
type AccountRole = "self" | "caregiver";
type GenderOption = "female" | "male" | "other" | "";
type AreaOption = "rural" | "urban" | "";
type OccupationOption =
  | "student"
  | "farmer"
  | "salaried"
  | "self_employed"
  | "homemaker"
  | "unemployed"
  | "retired"
  | "";
type CategoryOption =
  | "general"
  | "obc"
  | "sc"
  | "st"
  | "ews"
  | "nt_vjnt"
  | "";
type DisabilityTier = "40" | "80" | "";

interface FieldErrors {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
  age?: string;
}

interface TouchedFields {
  name?: boolean;
  email?: boolean;
  phone?: boolean;
  password?: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-up was cancelled. You can try again anytime.",
  google_not_configured:
    "Google sign-in is not configured yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
  google_email_unverified:
    "Your Google email address must be verified before creating an account.",
  google_account_conflict:
    "This email is already linked to a different Google account.",
  google_auth_failed:
    "Could not complete Google sign-in. Please try again.",
  rate_limited:
    "Too many sign-in attempts. Please wait a minute and try again.",
};
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const LANGUAGE_OPTIONS: { code: PreferredLang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिंदी" },
  { code: "mr", label: "मराठी" },
];

const ROLE_OPTIONS: { id: AccountRole; label: string }[] = [
  { id: "self", label: "Myself" },
  { id: "caregiver", label: "Someone else" },
];

const GENDER_OPTIONS: { id: Exclude<GenderOption, "">; label: string }[] = [
  { id: "female", label: "Female" },
  { id: "male", label: "Male" },
  { id: "other", label: "Other" },
];

const AREA_OPTIONS: { id: Exclude<AreaOption, "">; label: string }[] = [
  { id: "rural", label: "Rural" },
  { id: "urban", label: "Urban" },
];

const OCCUPATION_OPTIONS: {
  id: Exclude<OccupationOption, "">;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: "student", label: "Student", icon: GraduationCap },
  { id: "farmer", label: "Farmer", icon: Sprout },
  { id: "salaried", label: "Salaried", icon: Briefcase },
  { id: "self_employed", label: "Self-employed", icon: Store },
  { id: "homemaker", label: "Homemaker", icon: Home },
  { id: "unemployed", label: "Unemployed", icon: User },
  { id: "retired", label: "Retired", icon: Clock },
];

const CATEGORY_OPTIONS: { id: Exclude<CategoryOption, "">; label: string }[] = [
  { id: "general", label: "General" },
  { id: "obc", label: "OBC" },
  { id: "sc", label: "SC" },
  { id: "st", label: "ST" },
  { id: "ews", label: "EWS" },
  { id: "nt_vjnt", label: "NT / VJNT" },
];

const INCOME_OPTIONS: SelectOption[] = [
  { value: "under_1l", label: "Under ₹1L" },
  { value: "1l_2_5l", label: "₹1L – ₹2.5L" },
  { value: "2_5l_5l", label: "₹2.5L – ₹5L" },
  { value: "5l_8l", label: "₹5L – ₹8L" },
  { value: "above_8l", label: "Above ₹8L" },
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
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi (NCT)",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
].map((name) => ({ value: name, label: name }));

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

export function SignUpFlow() {
  const reduced = !!useReducedMotion();
  const [step, setStep] = useState<SignUpStep>(1);

  // Step 1: Account
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [usedGooglePreview, setUsedGooglePreview] = useState(false);

  // Step 2: About you
  const [language, setLanguage] = useState<PreferredLang>("en");
  const [role, setRole] = useState<AccountRole>("self");
  const [gender, setGender] = useState<GenderOption>("");
  const [age, setAge] = useState("");
  const [area, setArea] = useState<AreaOption>("");
  const [stateName, setStateName] = useState("");

  // Step 3: Your background
  const [occupation, setOccupation] = useState<OccupationOption>("");
  const [category, setCategory] = useState<CategoryOption>("");
  const [income, setIncome] = useState("");
  const [hasDisability, setHasDisability] = useState<"no" | "yes">("no");
  const [disabilityTier, setDisabilityTier] = useState<DisabilityTier>("");

  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState<TouchedFields>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [profileVersion, setProfileVersion] = useState<number | undefined>(
    undefined
  );
  const [announcement, setAnnouncement] = useState("");

  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const activeTransitionRef = useRef<{ finished: Promise<void> } | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);

  const isDarkRendered =
    themePref === "dark" || (themePref === "system" && systemDark);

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

    const params = new URLSearchParams(window.location.search);
    const errCode = params.get("error");
    if (errCode && GOOGLE_ERROR_MESSAGES[errCode]) {
      setFormError(GOOGLE_ERROR_MESSAGES[errCode]);
      setAnnouncement(GOOGLE_ERROR_MESSAGES[errCode]);
      params.delete("error");
      const cleanQuery = params.toString();
      const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", cleanUrl);
    }

    let cancelled = false;
    if (params.get("step") === "2") {
      fetch("/api/profile", { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json().catch(() => null)) as
            | {
                ok: true;
                data: {
                  user: { id: string; email: string; name: string };
                  profile: Record<string, unknown>;
                  preferences: { language?: PreferredLang; role?: AccountRole };
                  version: number;
                };
              }
            | null;
        })
        .then((json) => {
          if (cancelled || !json || !json.ok) return;
          const { user, profile, preferences, version } = json.data;
          setUsedGooglePreview(false);
          setAccountCreated(true);
          setName(user.name);
          setEmail(user.email);
          setProfileVersion(version);
          if (preferences.language) setLanguage(preferences.language);
          if (preferences.role) setRole(preferences.role);
          if (typeof profile.gender === "string") {
            setGender(profile.gender as GenderOption);
          }
          if (typeof profile.age === "number") {
            setAge(String(profile.age));
          }
          if (typeof profile.area === "string") {
            setArea(profile.area as AreaOption);
          }
          if (typeof profile.state === "string") {
            setStateName(profile.state);
          }
          if (typeof profile.occupation === "string") {
            setOccupation(profile.occupation as OccupationOption);
          }
          if (typeof profile.category === "string") {
            setCategory(profile.category as CategoryOption);
          }
          if (typeof profile.income === "string") {
            setIncome(profile.income);
          }
          if (profile.hasDisability === true) {
            setHasDisability("yes");
            if (
              profile.disabilityTier === "40" ||
              profile.disabilityTier === "80"
            ) {
              setDisabilityTier(profile.disabilityTier);
            }
          }
          setStep(2);
          setAnnouncement("Signed in with Google. Step 2 of 3: About you.");
          window.requestAnimationFrame(() => headingRef.current?.focus());
        })
        .catch(() => {
          // Stay on Step 1 if session cannot be verified
        });
    }

    return () => {
      cancelled = true;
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

  const focusHeading = () => {
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  const validateField = (
    field: keyof FieldErrors,
    val: string
  ): string | undefined => {
    if (field === "name") {
      return val.trim() ? undefined : "Enter your full name.";
    }
    if (field === "email") {
      const trimmed = val.trim();
      if (!trimmed) return "Enter your email address.";
      if (!EMAIL_RE.test(trimmed)) return "Enter a valid email address.";
      return undefined;
    }
    if (field === "phone") {
      const trimmed = val.trim();
      if (!trimmed) return "Enter your mobile number.";
      if (!normalizeE164(trimmed)) {
        return "Enter a valid mobile number (e.g. +91 98765 43210).";
      }
      return undefined;
    }
    if (field === "password") {
      if (!val) return "Create a password.";
      if (val.length < 8) return "Use at least 8 characters.";
      return undefined;
    }
    if (field === "age") {
      if (!val.trim()) return undefined;
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1 || num > 120) {
        return "Enter an age between 1 and 120.";
      }
      return undefined;
    }
    return undefined;
  };

  const handleBlur = (field: keyof TouchedFields, val: string) => {
    if (!touched[field]) return;
    setErrors((prev) => ({ ...prev, [field]: validateField(field, val) }));
  };

  const handleStep1Submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    if (accountCreated && !usedGooglePreview) {
      setStep(2);
      setAnnouncement("Step 2 of 3: About you.");
      focusHeading();
      return;
    }

    const nextErrors: FieldErrors = {
      name: validateField("name", name),
      email: validateField("email", email),
      phone: validateField("phone", phone),
      password: validateField("password", password),
    };
    setErrors(nextErrors);
    setTouched({ name: true, email: true, phone: true, password: true });

    if (nextErrors.name) {
      nameRef.current?.focus();
      setAnnouncement("Please enter your full name.");
      return;
    }
    if (nextErrors.email) {
      emailRef.current?.focus();
      setAnnouncement("Please enter a valid email address.");
      return;
    }
    if (nextErrors.phone) {
      phoneRef.current?.focus();
      setAnnouncement("Please enter a valid mobile number.");
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      setAnnouncement("Password must be at least 8 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { user: { id: string; email: string; name: string } } }
        | { ok: false; error?: { code?: string; message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        const code = json && !json.ok ? json.error?.code : undefined;
        const message =
          (json && !json.ok ? json.error?.message : undefined) ??
          "Could not create your account. Please try again.";
        if (code === "EMAIL_TAKEN") {
          setErrors((prev) => ({ ...prev, email: message }));
          emailRef.current?.focus();
        } else {
          setFormError(message);
        }
        setAnnouncement(message);
        return;
      }

      setUsedGooglePreview(false);
      setAccountCreated(true);
      setProfileVersion(1);
      setStep(2);
      setAnnouncement("Account created. Step 2 of 3: About you.");
      focusHeading();
    } catch {
      const msg = "Network error. Please check your connection and try again.";
      setFormError(msg);
      setAnnouncement(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleContinue = () => {
    if (isSubmitting || isGoogleRedirecting) return;
    setErrors({});
    setFormError(null);
    setIsGoogleRedirecting(true);
    setAnnouncement("Redirecting to Google sign-in.");
    window.location.assign("/api/auth/google?mode=signup&next=%2Fdashboard");
  };

  const handleStep2Submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ageErr = validateField("age", age);
    if (ageErr) {
      setErrors((prev) => ({ ...prev, age: ageErr }));
      ageRef.current?.focus();
      setAnnouncement(ageErr);
      return;
    }
    setErrors((prev) => ({ ...prev, age: undefined }));
    setStep(3);
    setAnnouncement("Step 3 of 3: Your background.");
    focusHeading();
  };

  const persistProfile = async (): Promise<boolean> => {
    if (usedGooglePreview || !accountCreated) {
      return true;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim() || "Citizen",
        language,
        role,
        age: age.trim() ? Number(age.trim()) : null,
        gender: gender || null,
        state: stateName || null,
        area: area || null,
        occupation: occupation || null,
        category: category || null,
        income: (income || null) as
          | "under_1l"
          | "1l_2_5l"
          | "2_5l_5l"
          | "5l_8l"
          | "above_8l"
          | null,
        hasDisability: hasDisability === "yes",
        disabilityTier:
          hasDisability === "yes" && disabilityTier ? disabilityTier : null,
        ...(profileVersion !== undefined ? { expectedVersion: profileVersion } : {}),
      };

      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { version?: number } }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        const msg =
          (json && !json.ok ? json.error?.message : undefined) ??
          "Could not save your profile details. Please try again.";
        setFormError(msg);
        setAnnouncement(msg);
        return false;
      }

      if (typeof json.data.version === "number") {
        setProfileVersion(json.data.version);
      }
      return true;
    } catch {
      const msg = "Network error while saving your profile. Please try again.";
      setFormError(msg);
      setAnnouncement(msg);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStep3Submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    const saved = await persistProfile();
    if (!saved) return;
    setStep("done");
    setAnnouncement("Account ready.");
    focusHeading();
  };

  const goToStep = (next: SignUpStep, msg: string) => {
    setStep(next);
    setAnnouncement(msg);
    focusHeading();
  };

  const summaryTags = [
    LANGUAGE_OPTIONS.find((l) => l.code === language)?.label,
    role === "caregiver" ? "Caregiver" : "For myself",
    age.trim() ? `${age.trim()} yrs` : null,
    GENDER_OPTIONS.find((g) => g.id === gender)?.label,
    stateName || null,
    AREA_OPTIONS.find((a) => a.id === area)?.label,
    OCCUPATION_OPTIONS.find((o) => o.id === occupation)?.label,
    CATEGORY_OPTIONS.find((c) => c.id === category)?.label,
    INCOME_OPTIONS.find((i) => i.value === income)?.label,
    hasDisability === "yes"
      ? disabilityTier
        ? `PwD (${disabilityTier}%+)`
        : "PwD"
      : null,
  ].filter(Boolean) as string[];

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[var(--color-bg-auth-page)] px-5 py-8 text-[var(--color-text-primary)]">
      {/* Corner Day/Night theme switcher */}
      <button
        type="button"
        onClick={handleToggleTheme}
        aria-label={
          isDarkRendered ? "Switch to day mode" : "Switch to night mode"
        }
        className="schemio-btn schemio-nav-ghost fixed end-5 top-5 z-30 grid h-10 w-10 cursor-pointer place-items-center rounded-full text-[var(--color-text-primary)]"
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

      {/* Centered Single-Column Sign-Up Flow */}
      <main id="main-content" className="w-full max-w-[400px]">
        <div role="status" aria-live="polite" className="sr-only">
          {announcement}
        </div>

        {/* Top Row: Brand Mark + Compact Step Counter */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            aria-label="Schemio home"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-transform duration-150 active:scale-95"
          >
            <SchemioLogo className="h-[26px] w-[26px]" />
          </Link>
          {step !== "done" && (
            <span className="tabular-nums text-[0.75rem] font-medium text-[var(--color-text-secondary)]">
              {step} / 3
            </span>
          )}
        </div>

        {/* Thin 3-Segment Progress Bar */}
        {step !== "done" && (
          <nav aria-label="Sign-up progress" className="mt-3.5">
            <ol className="grid grid-cols-3 gap-1.5">
              {([1, 2, 3] as const).map((idx) => (
                <li key={idx} aria-current={step === idx ? "step" : undefined}>
                  <span
                    aria-hidden="true"
                    className={`block h-1 w-full rounded-full transition-colors duration-200 ${
                      step >= idx
                        ? "bg-[var(--color-accent-solid)]"
                        : "bg-[var(--color-border-subtle)]"
                    }`}
                  />
                  <span className="sr-only">
                    Step {idx} of 3
                    {idx === 1
                      ? ": Account"
                      : idx === 2
                        ? ": About you"
                        : ": Background"}
                  </span>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* STEP 1 — Account */}
        {step === 1 && (
          <section aria-labelledby="signup-h-1">
            <h1
              ref={headingRef}
              id="signup-h-1"
              tabIndex={-1}
              className="mt-5 text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)] outline-none"
            >
              Create your account
            </h1>

            <form
              onSubmit={handleStep1Submit}
              method="POST"
              noValidate
              className="mt-5 space-y-3.5"
            >
              <div>
                <label
                  htmlFor="signup-name"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Full name
                </label>
                <input
                  ref={nameRef}
                  id="signup-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  required
                  value={name}
                  onChange={(e) => {
                    const v = e.target.value;
                    setName(v);
                    setTouched((prev) => ({ ...prev, name: true }));
                    if (errors.name && !validateField("name", v)) {
                      setErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  onBlur={() => handleBlur("name", name)}
                  aria-invalid={errors.name ? "true" : "false"}
                  aria-describedby={errors.name ? "signup-name-err" : undefined}
                  placeholder="Full name"
                  className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                    errors.name ? "auth-input-invalid" : ""
                  }`}
                />
                {errors.name && (
                  <p
                    id="signup-name-err"
                    className="mt-1 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.name}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEmail(v);
                    setTouched((prev) => ({ ...prev, email: true }));
                    if (errors.email && !validateField("email", v)) {
                      setErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  onBlur={() => handleBlur("email", email)}
                  aria-invalid={errors.email ? "true" : "false"}
                  aria-describedby={errors.email ? "signup-email-err" : undefined}
                  placeholder="you@example.com"
                  className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] ${
                    errors.email ? "auth-input-invalid" : ""
                  }`}
                />
                {errors.email && (
                  <p
                    id="signup-email-err"
                    className="mt-1 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.email}</span>
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="signup-phone"
                    className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Mobile number
                  </label>
                  <span className="text-[0.75rem] text-[var(--color-text-secondary)]">
                    Required
                  </span>
                </div>
                <input
                  ref={phoneRef}
                  id="signup-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="next"
                  required
                  value={phone}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPhone(v);
                    setTouched((prev) => ({ ...prev, phone: true }));
                    if (errors.phone && !validateField("phone", v)) {
                      setErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  onBlur={() => handleBlur("phone", phone)}
                  aria-invalid={errors.phone ? "true" : "false"}
                  aria-describedby={errors.phone ? "signup-phone-err" : undefined}
                  placeholder="+91 98765 43210"
                  className={`auth-input h-[46px] w-full rounded-full px-4 text-[1rem] tabular-nums ${
                    errors.phone ? "auth-input-invalid" : ""
                  }`}
                />
                {errors.phone && (
                  <p
                    id="signup-phone-err"
                    className="mt-1 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.phone}</span>
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="signup-password"
                    className="text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Password
                  </label>
                  <span
                    id="signup-password-hint"
                    className="text-[0.75rem] text-[var(--color-text-secondary)]"
                  >
                    8+ characters
                  </span>
                </div>
                <div className="relative">
                  <input
                    ref={passwordRef}
                    id="signup-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    enterKeyHint="next"
                    required
                    value={password}
                    onChange={(e) => {
                      const v = e.target.value;
                      setPassword(v);
                      setTouched((prev) => ({ ...prev, password: true }));
                      if (errors.password && !validateField("password", v)) {
                        setErrors((prev) => ({ ...prev, password: undefined }));
                      }
                    }}
                    onBlur={() => handleBlur("password", password)}
                    aria-invalid={errors.password ? "true" : "false"}
                    aria-describedby={
                      errors.password
                        ? "signup-password-hint signup-password-err"
                        : "signup-password-hint"
                    }
                    placeholder="Create a password"
                    className={`auth-input h-[46px] w-full rounded-full py-2.5 ps-4 pe-12 text-[1rem] ${
                      errors.password ? "auth-input-invalid" : ""
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    aria-describedby="signup-pw-note"
                    className="schemio-btn absolute end-1 top-1/2 flex min-h-10 min-w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:text-[var(--color-text-heading)]"
                  >
                    {showPassword ? (
                      <Eye className="h-[17px] w-[17px]" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-[17px] w-[17px]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                  <span id="signup-pw-note" className="sr-only">
                    Shows password text on screen.
                  </span>
                </div>
                {errors.password && (
                  <p
                    id="signup-password-err"
                    className="mt-1 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.password}</span>
                  </p>
                )}
              </div>

              <div className="pt-1.5">
                {formError && (
                  <p
                    role="alert"
                    className="mb-2.5 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="schemio-btn schemio-btn-primary h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSubmitting ? "Creating account…" : "Continue"}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || isGoogleRedirecting}
                  onClick={handleGoogleContinue}
                  className="schemio-btn mt-2.5 flex h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[var(--color-bg-auth-pill)] text-[0.875rem] font-medium text-[var(--color-text-heading)] hover:bg-[var(--color-bg-auth-pill-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>
                    {isGoogleRedirecting
                      ? "Redirecting…"
                      : "Continue with Google"}
                  </span>
                </button>
              </div>
            </form>

            <p className="mt-5 text-center text-[0.8125rem] text-[var(--color-text-secondary)]">
              Already have an account?{" "}
              <Link
                href="/signin"
                className="font-semibold text-[var(--color-accent-solid)] underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </section>
        )}

        {/* STEP 2 — About you */}
        {step === 2 && (
          <section aria-labelledby="signup-h-2">
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => goToStep(1, "Step 1 of 3: Account.")}
                className="schemio-btn -ms-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-2 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-auth-pill)] hover:text-[var(--color-text-heading)]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => goToStep(3, "Step 3 of 3: Your background.")}
                className="schemio-btn -me-2 inline-flex min-h-9 cursor-pointer items-center rounded-full px-2.5 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-auth-pill)] hover:text-[var(--color-text-heading)]"
              >
                Skip
              </button>
            </div>

            <h1
              ref={headingRef}
              id="signup-h-2"
              tabIndex={-1}
              className="mt-2 text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)] outline-none"
            >
              About you
            </h1>

            <form
              onSubmit={handleStep2Submit}
              method="POST"
              noValidate
              className="mt-4 space-y-4"
            >
              {/* Language */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Language
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const selected = language === opt.code;
                    return (
                      <label
                        key={opt.code}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="language"
                          value={opt.code}
                          checked={selected}
                          onChange={() => setLanguage(opt.code)}
                          className="sr-only"
                        />
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Checking for */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Checking for
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((opt) => {
                    const selected = role === opt.id;
                    return (
                      <label
                        key={opt.id}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="role"
                          value={opt.id}
                          checked={selected}
                          onChange={() => setRole(opt.id)}
                          className="sr-only"
                        />
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Gender */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Gender
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {GENDER_OPTIONS.map((opt) => {
                    const selected = gender === opt.id;
                    return (
                      <label
                        key={opt.id}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="gender"
                          value={opt.id}
                          checked={selected}
                          onChange={() => setGender(opt.id)}
                          className="sr-only"
                        />
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Age & Area */}
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                <div>
                  <label
                    htmlFor="signup-age"
                    className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                  >
                    Age
                  </label>
                  <input
                    ref={ageRef}
                    id="signup-age"
                    name="age"
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={age}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setAge(digits);
                      if (errors.age && !validateField("age", digits)) {
                        setErrors((prev) => ({ ...prev, age: undefined }));
                      }
                    }}
                    aria-invalid={errors.age ? "true" : "false"}
                    aria-describedby={errors.age ? "signup-age-err" : undefined}
                    placeholder="e.g. 28"
                    className={`auth-input min-h-11 w-full rounded-full px-4 text-[1rem] tabular-nums ${
                      errors.age ? "auth-input-invalid" : ""
                    }`}
                  />
                </div>

                <fieldset>
                  <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                    Area
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {AREA_OPTIONS.map((opt) => {
                      const selected = area === opt.id;
                      return (
                        <label
                          key={opt.id}
                          data-selected={selected ? "true" : "false"}
                          className="auth-radio-pill flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-[0.875rem] font-medium text-[var(--color-text-primary)]"
                        >
                          <input
                            type="radio"
                            name="area"
                            value={opt.id}
                            checked={selected}
                            onChange={() => setArea(opt.id)}
                            className="sr-only"
                          />
                          {selected && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                              strokeWidth={2.25}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
              {errors.age && (
                <p
                  id="signup-age-err"
                  className="-mt-2 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{errors.age}</span>
                </p>
              )}

              {/* Searchable Personalized State / UT Dropdown */}
              <div>
                <span
                  id="signup-state-label"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  State / UT
                </span>
                <PersonalizedSelect
                  id="signup-state"
                  name="state"
                  labelId="signup-state-label"
                  value={stateName}
                  onChange={setStateName}
                  options={STATE_OPTIONS}
                  placeholder="Select state or UT"
                  searchable
                  searchPlaceholder="Search state…"
                  leadingIcon={<MapPin className="h-4 w-4" strokeWidth={1.75} />}
                />
              </div>

              <div className="pt-1.5">
                <button
                  type="submit"
                  className="schemio-btn schemio-btn-primary h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)]"
                >
                  Continue
                </button>
              </div>
            </form>
          </section>
        )}

        {/* STEP 3 — Your background */}
        {step === 3 && (
          <section aria-labelledby="signup-h-3">
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => goToStep(2, "Step 2 of 3: About you.")}
                className="schemio-btn -ms-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-2 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-auth-pill)] hover:text-[var(--color-text-heading)]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  if (isSubmitting) return;
                  const saved = await persistProfile();
                  if (!saved) return;
                  goToStep("done", "Account ready.");
                }}
                className="schemio-btn -me-2 inline-flex min-h-9 cursor-pointer items-center rounded-full px-2.5 text-[0.8125rem] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-auth-pill)] hover:text-[var(--color-text-heading)] disabled:opacity-60"
              >
                Skip
              </button>
            </div>

            <h1
              ref={headingRef}
              id="signup-h-3"
              tabIndex={-1}
              className="mt-2 text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)] outline-none"
            >
              Your background
            </h1>

            <form
              onSubmit={handleStep3Submit}
              method="POST"
              noValidate
              className="mt-4 space-y-4"
            >
              {/* Occupation Icon Pills */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Occupation
                </legend>
                <div className="flex flex-wrap gap-2">
                  {OCCUPATION_OPTIONS.map(({ id, label, icon: Icon }) => {
                    const selected = occupation === id;
                    return (
                      <label
                        key={id}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="occupation"
                          value={id}
                          checked={selected}
                          onChange={() => setOccupation(id)}
                          className="sr-only"
                        />
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            selected
                              ? "text-[var(--color-accent-solid)]"
                              : "text-[var(--color-text-secondary)]"
                          }`}
                          strokeWidth={1.85}
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Category */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Category
                </legend>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_OPTIONS.map((opt) => {
                    const selected = category === opt.id;
                    return (
                      <label
                        key={opt.id}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="category"
                          value={opt.id}
                          checked={selected}
                          onChange={() => setCategory(opt.id)}
                          className="sr-only"
                        />
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Annual family income (Personalized Dropdown) */}
              <div>
                <span
                  id="signup-income-label"
                  className="mb-1.5 block text-[0.8125rem] font-semibold text-[var(--color-text-heading)]"
                >
                  Annual family income
                </span>
                <PersonalizedSelect
                  id="signup-income"
                  name="income"
                  labelId="signup-income-label"
                  value={income}
                  onChange={setIncome}
                  options={INCOME_OPTIONS}
                  placeholder="Select income range"
                  leadingIcon={
                    <IndianRupee className="h-4 w-4" strokeWidth={1.75} />
                  }
                />
              </div>

              {/* Disability (PwD) */}
              <fieldset>
                <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                  Disability (PwD)
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "no", label: "No" },
                      { id: "yes", label: "Yes" },
                    ] as const
                  ).map((opt) => {
                    const selected = hasDisability === opt.id;
                    return (
                      <label
                        key={opt.id}
                        data-selected={selected ? "true" : "false"}
                        className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.875rem] font-medium text-[var(--color-text-primary)]"
                      >
                        <input
                          type="radio"
                          name="hasDisability"
                          value={opt.id}
                          checked={selected}
                          onChange={() => {
                            setHasDisability(opt.id);
                            if (opt.id === "no") setDisabilityTier("");
                          }}
                          className="sr-only"
                        />
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Conditional Benchmark Level */}
              <AnimatePresence initial={false}>
                {hasDisability === "yes" && (
                  <motion.div
                    initial={
                      reduced ? { opacity: 0 } : { opacity: 0, height: 0 }
                    }
                    animate={
                      reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }
                    }
                    exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{
                      duration: reduced ? 0.12 : 0.22,
                      ease: EASE_OUT,
                    }}
                    className="overflow-hidden"
                  >
                    <fieldset className="pt-0.5">
                      <legend className="mb-1.5 text-[0.8125rem] font-semibold text-[var(--color-text-heading)]">
                        Benchmark level
                      </legend>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: "40", label: "40%+ Benchmark" },
                            { id: "80", label: "80%+ Severe" },
                          ] as const
                        ).map((opt) => {
                          const selected = disabilityTier === opt.id;
                          return (
                            <label
                              key={opt.id}
                              data-selected={selected ? "true" : "false"}
                              className="auth-radio-pill flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-[var(--color-text-primary)]"
                            >
                              <input
                                type="radio"
                                name="disabilityTier"
                                value={opt.id}
                                checked={selected}
                                onChange={() => setDisabilityTier(opt.id)}
                                className="sr-only"
                              />
                              {selected && (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent-solid)]"
                                  strokeWidth={2.25}
                                  aria-hidden="true"
                                />
                              )}
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="pt-1.5">
                {formError && (
                  <p
                    role="alert"
                    className="mb-2.5 flex items-center gap-1.5 px-2 text-[0.75rem] font-medium text-[var(--color-text-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="schemio-btn schemio-btn-primary h-[46px] w-full cursor-pointer rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSubmitting ? "Saving profile…" : "Finish setup"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* DONE — Compact Confirmation */}
        {step === "done" && (
          <section aria-labelledby="signup-h-done" className="mt-6">
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-[var(--color-accent-solid)]"
                strokeWidth={2}
                aria-hidden="true"
              />
              <h1
                ref={headingRef}
                id="signup-h-done"
                tabIndex={-1}
                className="text-[1.25rem] font-semibold tracking-[-0.02em] text-[var(--color-text-heading)] outline-none"
              >
                You&apos;re all set
              </h1>
              {usedGooglePreview && (
                <span className="rounded-full bg-[var(--color-bg-auth-pill)] px-2.5 py-0.5 text-[0.6875rem] font-medium text-[var(--color-text-secondary)]">
                  Preview
                </span>
              )}
            </div>

            {!usedGooglePreview && email.trim() && (
              <p className="mt-2 text-[0.875rem] text-[var(--color-text-secondary)]">
                {name.trim() ? `${name.trim()} · ` : ""}
                {email.trim()}
              </p>
            )}

            {summaryTags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {summaryTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-auth-pill)] px-3 py-1 text-[0.75rem] font-medium text-[var(--color-text-heading)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p className="mt-4 text-[0.8125rem] text-[var(--color-text-secondary)]">
              Add documents or WhatsApp alerts anytime in Co-Pilot.
            </p>

            <Link
              href="/dashboard"
              className="schemio-btn schemio-btn-primary mt-5 flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[var(--color-accent-solid)] text-[0.9375rem] font-medium text-[var(--color-text-on-accent)] no-underline"
            >
              <span>Start checking schemes</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </section>
        )}

        {/* Understated Footer */}
        <footer className="mt-7 flex items-center justify-between text-[0.75rem] text-[var(--color-text-secondary)]/85">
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
