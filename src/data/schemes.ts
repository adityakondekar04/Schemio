export type PreferredLang = "en" | "hi" | "mr";
export type AccountRole = "self" | "caregiver";
export type GenderOption = "female" | "male" | "other";
export type AreaOption = "rural" | "urban";
export type OccupationOption =
  | "student"
  | "farmer"
  | "salaried"
  | "self_employed"
  | "homemaker"
  | "unemployed"
  | "retired";
export type CategoryOption =
  | "general"
  | "obc"
  | "sc"
  | "st"
  | "ews"
  | "nt_vjnt";
export type IncomeBand =
  | "under_1l"
  | "1l_2_5l"
  | "2_5l_5l"
  | "5l_8l"
  | "above_8l";
export type DisabilityTier = "40" | "80";

export interface DashboardProfile {
  name: string;
  language: PreferredLang;
  role: AccountRole;
  age?: number;
  gender?: GenderOption;
  state?: string;
  area?: AreaOption;
  occupation?: OccupationOption;
  category?: CategoryOption;
  income?: IncomeBand;
  hasDisability?: boolean;
  disabilityTier?: DisabilityTier;
}

export const PROFILE_STORAGE_KEY = "schemio-profile";

export const DEFAULT_PROFILE: DashboardProfile = {
  name: "Citizen",
  language: "en",
  role: "self",
  state: "Maharashtra",
  area: "urban",
  occupation: "student",
  income: "1l_2_5l",
  hasDisability: true,
  disabilityTier: "40",
};

export function loadProfile(): DashboardProfile {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<DashboardProfile>;
    if (!parsed || typeof parsed !== "object") return DEFAULT_PROFILE;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      name:
        typeof parsed.name === "string" && parsed.name.trim()
          ? parsed.name.trim()
          : DEFAULT_PROFILE.name,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: DashboardProfile) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore blocked storage
  }
}

export type RuleResult = "pass" | "fail" | "unknown";
export type SchemeVerdictStatus = "eligible" | "needs_info" | "ineligible";
export type SchemeLevel = "Central" | "Maharashtra";
export type SchemeCategory =
  | "Disability"
  | "Education"
  | "Farmers"
  | "Women"
  | "Livelihood";
export type SchemeMode = "Online" | "1 Visit" | "Hybrid";

export interface SchemeDocument {
  name: string;
  stepZero?: boolean;
  mode: "Online" | "In-person";
}

export interface SchemeRule {
  label: string;
  citation: string;
  evaluate: (profile: DashboardProfile) => RuleResult;
}

export interface SchemeItem {
  id: string;
  slug: string;
  name: string;
  level: SchemeLevel;
  category: SchemeCategory;
  benefit: string;
  description: string;
  mode: SchemeMode;
  highlightTag: string;
  officialUrl: string;
  portalLabel: string;
  lastVerified: string;
  documents: SchemeDocument[];
  rules: SchemeRule[];
}

export interface SchemeEvaluation {
  status: SchemeVerdictStatus;
  passed: number;
  total: number;
  missingCount: number;
  trace: { label: string; citation: string; result: RuleResult }[];
}

function incomeMaxCheck(
  income: IncomeBand | undefined,
  maxAllowed: "50k" | "2_5l" | "3_6l"
): RuleResult {
  if (!income) return "unknown";
  if (maxAllowed === "50k") {
    return income === "under_1l" ? "unknown" : "fail";
  }
  if (maxAllowed === "2_5l") {
    return income === "under_1l" || income === "1l_2_5l" ? "pass" : "fail";
  }
  // 3.6L cap (ADIP ₹30,000/mo)
  if (income === "under_1l" || income === "1l_2_5l") return "pass";
  if (income === "2_5l_5l") return "unknown";
  return "fail";
}

export const SCHEMES: SchemeItem[] = [
  {
    id: "udid-card",
    slug: "udid-card",
    name: "UDID Card (Swavlamban)",
    level: "Central",
    category: "Disability",
    benefit: "Universal PwD ID",
    description:
      "Foundational national disability ID required to unlock pensions, travel passes, scholarships, and assistive aids.",
    mode: "1 Visit",
    highlightTag: "UDID Step-0",
    officialUrl: "https://www.swavlambancard.gov.in",
    portalLabel: "swavlambancard.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Online Application (Swavlamban)", stepZero: true, mode: "Online" },
      { name: "Aadhaar Card & Address Proof", mode: "Online" },
      { name: "District Medical Board Assessment", mode: "In-person" },
    ],
    rules: [
      {
        label: "Person with disability",
        citation: "RPwD Act 2016, Sec. 56",
        evaluate: (p) =>
          p.hasDisability === undefined
            ? "unknown"
            : p.hasDisability
              ? "pass"
              : "fail",
      },
      {
        label: "Indian resident (any state)",
        citation: "DEPwD Swavlamban Guidelines §2.1",
        evaluate: (p) => (p.state ? "pass" : "unknown"),
      },
    ],
  },
  {
    id: "sanjay-gandhi-niradhar",
    slug: "sanjay-gandhi-niradhar",
    name: "Sanjay Gandhi Niradhar Anudan Yojana",
    level: "Maharashtra",
    category: "Disability",
    benefit: "₹1,500 / month",
    description:
      "Monthly state pension for Maharashtra residents with 40%+ benchmark disability and low annual family income.",
    mode: "Hybrid",
    highlightTag: "State pension",
    officialUrl: "https://aaplesarkar.mahaonline.gov.in",
    portalLabel: "aaplesarkar.mahaonline.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Card / Disability Certificate (40%+)", stepZero: true, mode: "In-person" },
      { name: "Aadhaar–Bank Seeding (DBT)", stepZero: true, mode: "Online" },
      { name: "Income Certificate (≤ ₹50,000)", mode: "Online" },
      { name: "Maharashtra Domicile Proof", mode: "Online" },
    ],
    rules: [
      {
        label: "Maharashtra resident",
        citation: "MH Social Justice GR 2024 §1.2",
        evaluate: (p) =>
          !p.state ? "unknown" : p.state === "Maharashtra" ? "pass" : "fail",
      },
      {
        label: "Disability ≥ 40%",
        citation: "MH GR §2.1 (RPwD Benchmark)",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "40" || p.disabilityTier === "80") return "pass";
          return "unknown";
        },
      },
      {
        label: "Family income ≤ ₹50,000 / year",
        citation: "MH GR §3.1 (Income Ceiling)",
        evaluate: (p) => incomeMaxCheck(p.income, "50k"),
      },
    ],
  },
  {
    id: "igndps-disability-pension",
    slug: "igndps-disability-pension",
    name: "Indira Gandhi National Disability Pension",
    level: "Central",
    category: "Disability",
    benefit: "Central monthly pension",
    description:
      "NSAP central pension supporting BPL adults aged 18–79 living with severe (80%+) or multiple disabilities.",
    mode: "Hybrid",
    highlightTag: "80%+ severe tier",
    officialUrl: "https://nsap.nic.in",
    portalLabel: "nsap.nic.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID / Severe Disability Certificate (80%+)", stepZero: true, mode: "In-person" },
      { name: "BPL Ration Card / Income Proof", mode: "Online" },
      { name: "Aadhaar-seeded Bank Passbook", mode: "Online" },
    ],
    rules: [
      {
        label: "Severe disability ≥ 80%",
        citation: "MoRD NSAP Guidelines §4.1",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "80") return "pass";
          if (p.disabilityTier === "40") return "fail";
          return "unknown";
        },
      },
      {
        label: "Age 18 to 79 years",
        citation: "MoRD NSAP Guidelines §4.2",
        evaluate: (p) =>
          p.age === undefined
            ? "unknown"
            : p.age >= 18 && p.age <= 79
              ? "pass"
              : "fail",
      },
      {
        label: "BPL / low-income household",
        citation: "MoRD NSAP Guidelines §4.3",
        evaluate: (p) =>
          !p.income
            ? "unknown"
            : p.income === "under_1l"
              ? "pass"
              : "fail",
      },
    ],
  },
  {
    id: "adip-assistive-devices",
    slug: "adip-assistive-devices",
    name: "ADIP Assistive Devices Scheme",
    level: "Central",
    category: "Disability",
    benefit: "Up to 100% subsidy",
    description:
      "Free or subsidized wheelchairs, hearing aids, prosthetics, and smart canes for benchmark PwDs.",
    mode: "Hybrid",
    highlightTag: "36-mo cooldown",
    officialUrl: "https://adip.depwd.gov.in",
    portalLabel: "adip.depwd.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Card (40%+)", stepZero: true, mode: "In-person" },
      { name: "Monthly Income Certificate", mode: "Online" },
      { name: "Aadhaar Card & Passport Photo", mode: "Online" },
    ],
    rules: [
      {
        label: "Disability ≥ 40%",
        citation: "DEPwD ADIP Revised 2022 §3.1",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "40" || p.disabilityTier === "80") return "pass";
          return "unknown";
        },
      },
      {
        label: "Monthly income ≤ ₹30,000",
        citation: "DEPwD ADIP Revised 2022 §3.2",
        evaluate: (p) => incomeMaxCheck(p.income, "3_6l"),
      },
    ],
  },
  {
    id: "post-matric-pwd-scholarship",
    slug: "post-matric-pwd-scholarship",
    name: "Post-Matric Scholarship for PwD Students",
    level: "Central",
    category: "Education",
    benefit: "Tuition + allowance",
    description:
      "Reimburses tuition fees and pays monthly maintenance allowances for students with 40%+ disability on NSP.",
    mode: "Online",
    highlightTag: "Fixed deadline",
    officialUrl: "https://scholarships.gov.in",
    portalLabel: "scholarships.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Card / Disability Certificate", stepZero: true, mode: "In-person" },
      { name: "Aadhaar–Bank Seeding (DBT)", stepZero: true, mode: "Online" },
      { name: "Income Certificate (≤ ₹2.5L)", mode: "Online" },
      { name: "Bonafide / Enrollment Certificate", mode: "Online" },
    ],
    rules: [
      {
        label: "Currently a student",
        citation: "DEPwD NSP Scholarship §2.1",
        evaluate: (p) =>
          !p.occupation
            ? "unknown"
            : p.occupation === "student"
              ? "pass"
              : "fail",
      },
      {
        label: "Disability ≥ 40%",
        citation: "DEPwD NSP Scholarship §2.2",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "40" || p.disabilityTier === "80") return "pass";
          return "unknown";
        },
      },
      {
        label: "Annual family income ≤ ₹2.5L",
        citation: "DEPwD NSP Scholarship §2.4",
        evaluate: (p) => incomeMaxCheck(p.income, "2_5l"),
      },
    ],
  },
  {
    id: "mh-pwd-bus-pass",
    slug: "mh-pwd-bus-pass",
    name: "MSRTC Divyang Concessional Bus Pass",
    level: "Maharashtra",
    category: "Disability",
    benefit: "Concessional travel",
    description:
      "Subsidized Maharashtra ST bus travel for 40%+ PwD citizens, including companion pass support for severe cases.",
    mode: "Hybrid",
    highlightTag: "Companion pass",
    officialUrl: "https://msrtc.maharashtra.gov.in",
    portalLabel: "msrtc.maharashtra.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Card (Mandatory)", stepZero: true, mode: "In-person" },
      { name: "Aadhaar & Address Proof", mode: "Online" },
      { name: "Depot Pass Verification", mode: "In-person" },
    ],
    rules: [
      {
        label: "Maharashtra resident",
        citation: "MSRTC Circular Divyang §1",
        evaluate: (p) =>
          !p.state ? "unknown" : p.state === "Maharashtra" ? "pass" : "fail",
      },
      {
        label: "Disability ≥ 40%",
        citation: "MSRTC Circular Divyang §2",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "40" || p.disabilityTier === "80") return "pass";
          return "unknown";
        },
      },
    ],
  },
  {
    id: "nhfdc-divyangjan-loan",
    slug: "nhfdc-divyangjan-loan",
    name: "NHFDC Divyangjan Swavalamban Loan",
    level: "Central",
    category: "Livelihood",
    benefit: "Low-interest credit",
    description:
      "Concessional business, shop, or self-employment credit for PwD entrepreneurs aged 18+ with no BPL cap.",
    mode: "Online",
    highlightTag: "No BPL cap",
    officialUrl: "https://www.nhfdc.nic.in",
    portalLabel: "nhfdc.nic.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "UDID Card / Disability Certificate", stepZero: true, mode: "In-person" },
      { name: "Simple Business / Skill Proposal", mode: "Online" },
      { name: "Aadhaar & Bank Statement", mode: "Online" },
    ],
    rules: [
      {
        label: "Disability ≥ 40%",
        citation: "NHFDC Swavalamban §1.1",
        evaluate: (p) => {
          if (p.hasDisability === false) return "fail";
          if (!p.hasDisability) return "unknown";
          if (p.disabilityTier === "40" || p.disabilityTier === "80") return "pass";
          return "unknown";
        },
      },
      {
        label: "Age 18 years or older",
        citation: "NHFDC Swavalamban §1.2",
        evaluate: (p) =>
          p.age === undefined ? "unknown" : p.age >= 18 ? "pass" : "fail",
      },
      {
        label: "Self-employed or seeking work",
        citation: "NHFDC Swavalamban §1.4",
        evaluate: (p) => {
          if (!p.occupation) return "unknown";
          if (p.occupation === "self_employed" || p.occupation === "unemployed") {
            return "pass";
          }
          return "fail";
        },
      },
    ],
  },
  {
    id: "pm-kisan",
    slug: "pm-kisan",
    name: "PM-KISAN Samman Nidhi",
    level: "Central",
    category: "Farmers",
    benefit: "₹6,000 / year",
    description:
      "Direct annual income support paid in three ₹2,000 DBT installments to eligible landholding farmer families.",
    mode: "Online",
    highlightTag: "Aadhaar DBT",
    officialUrl: "https://pmkisan.gov.in",
    portalLabel: "pmkisan.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "Aadhaar–Bank Seeding (e-KYC)", stepZero: true, mode: "Online" },
      { name: "7/12 Land Ownership Record", mode: "Online" },
    ],
    rules: [
      {
        label: "Occupation: Farmer",
        citation: "PM-KISAN Operational Guidelines §2",
        evaluate: (p) =>
          !p.occupation
            ? "unknown"
            : p.occupation === "farmer"
              ? "pass"
              : "fail",
      },
      {
        label: "Non-taxpayer exclusion check",
        citation: "PM-KISAN Exclusions §3(e)",
        evaluate: () => "unknown",
      },
    ],
  },
  {
    id: "majhi-ladki-bahin",
    slug: "majhi-ladki-bahin",
    name: "Mukhyamantri Majhi Ladki Bahin",
    level: "Maharashtra",
    category: "Women",
    benefit: "₹1,500 / month",
    description:
      "Direct monthly bank transfer for eligible women in Maharashtra aged 21–65 from households under ₹2.5L income.",
    mode: "Online",
    highlightTag: "DBT transfer",
    officialUrl: "https://ladakibahin.maharashtra.gov.in",
    portalLabel: "ladakibahin.maharashtra.gov.in",
    lastVerified: "Mar 2026",
    documents: [
      { name: "Aadhaar–Bank Seeding (DBT)", stepZero: true, mode: "Online" },
      { name: "Income Certificate (≤ ₹2.5L)", mode: "Online" },
      { name: "Maharashtra Domicile / Birth Proof", mode: "Online" },
    ],
    rules: [
      {
        label: "Maharashtra resident",
        citation: "WCD MH GR 2024 §1",
        evaluate: (p) =>
          !p.state ? "unknown" : p.state === "Maharashtra" ? "pass" : "fail",
      },
      {
        label: "Gender: Female",
        citation: "WCD MH GR 2024 §2.1",
        evaluate: (p) =>
          !p.gender ? "unknown" : p.gender === "female" ? "pass" : "fail",
      },
      {
        label: "Age 21 to 65 years",
        citation: "WCD MH GR 2024 §2.2",
        evaluate: (p) =>
          p.age === undefined
            ? "unknown"
            : p.age >= 21 && p.age <= 65
              ? "pass"
              : "fail",
      },
      {
        label: "Annual family income ≤ ₹2.5L",
        citation: "WCD MH GR 2024 §2.4",
        evaluate: (p) => incomeMaxCheck(p.income, "2_5l"),
      },
    ],
  },
];

export function evaluateScheme(
  scheme: SchemeItem,
  profile: DashboardProfile
): SchemeEvaluation {
  const trace = scheme.rules.map((rule) => ({
    label: rule.label,
    citation: rule.citation,
    result: rule.evaluate(profile),
  }));

  const passed = trace.filter((t) => t.result === "pass").length;
  const missingCount = trace.filter((t) => t.result === "unknown").length;
  const hasFail = trace.some((t) => t.result === "fail");

  let status: SchemeVerdictStatus = "eligible";
  if (hasFail) status = "ineligible";
  else if (missingCount > 0) status = "needs_info";

  return {
    status,
    passed,
    total: trace.length,
    missingCount,
    trace,
  };
}
