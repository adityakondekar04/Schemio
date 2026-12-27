import { Prisma } from "@prisma/client";
import { z } from "zod";
import { isAdminEmail } from "@/lib/auth/admin";
import { timingSafeEqualString } from "@/lib/auth/crypto";
import { getSessionUser } from "@/lib/auth/session";
import { profileToFacts } from "@/lib/facts/profileToFacts";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getDocumentDag, rowToSchemeDoc } from "@/lib/schemes/repository";
import type { DashboardProfile } from "@/lib/types/profile";
import {
  createSchemeRuleDocumentSchema,
  type AtomicPredicate,
  type RuleExpression,
} from "@/lib/types/rules";
import { matchAndNotify } from "@/lib/whatsapp/matcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_DATA_URL_LENGTH = 900_000; // ~650 KB binary image

const AdminStepSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(4).max(500),
  mode: z.enum(["online", "hybrid", "in_person"]).default("online"),
});

const AdminCreateSchemeSchema = z.object({
  name: z.string().trim().min(3, "Scheme name is required.").max(180),
  nameHi: z.string().trim().max(180).optional(),
  nameMr: z.string().trim().max(180).optional(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, and hyphens.")
    .max(100)
    .optional(),
  department: z.string().trim().min(2, "Department is required.").max(180),
  level: z.enum(["central", "state"]).default("state"),
  state: z.string().trim().max(80).optional(),
  benefitSummary: z
    .string()
    .trim()
    .min(5, "Benefit summary is required.")
    .max(300),
  overview: z.string().trim().min(10, "Scheme description is required.").max(1600),
  applicationMode: z
    .enum(["online_only", "hybrid", "in_person_required"])
    .default("online_only"),
  officialPortalUrl: z
    .string()
    .trim()
    .url("Provide a valid https:// official portal URL.")
    .startsWith("https://", "Official portal URL must start with https://"),
  deadlineType: z.enum(["rolling", "fixed"]).default("rolling"),
  deadlineDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Deadline date must be YYYY-MM-DD.")
    .optional(),
  deadlineLabel: z.string().trim().max(140).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).min(1).max(10).default(["scholarship", "student"]),
  requiredDocuments: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one required document.")
    .max(15),
  // Structured eligibility criteria -> compiled into real deterministic RuleExpression
  eligibility: z.object({
    state: z.string().trim().max(80).optional(),
    occupations: z.array(z.string().trim().min(1)).max(10).optional(),
    maxAnnualIncome: z.number().int().positive().max(10_000_000).optional(),
    minAge: z.number().int().min(0).max(120).optional(),
    maxAge: z.number().int().min(0).max(120).optional(),
    gender: z.enum(["any", "female", "male"]).optional(),
    minDisabilityPct: z.number().int().min(0).max(100).optional(),
    categories: z.array(z.string().trim().min(1)).max(8).optional(),
    bplOnly: z.boolean().optional(),
  }),
  applicationSteps: z.array(AdminStepSchema).max(10).optional(),
  youtubeUrl: z.string().trim().max(300).optional(),
  /** Either an /illustrations/schemes/*.svg path, https:// URL, or validated data:image/* base64 */
  coverImageUrl: z
    .string()
    .trim()
    .max(MAX_IMAGE_DATA_URL_LENGTH, "Uploaded image is too large (max ~600 KB).")
    .optional(),
  notifyEligibleUsers: z.boolean().default(true),
});

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return base || `scheme-${Date.now()}`;
}

function isSafeCoverImageUrl(url?: string): boolean {
  if (!url) return true;
  if (url.startsWith("/illustrations/")) return true;
  if (url.startsWith("https://")) return true;
  if (
    /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(url)
  ) {
    return true;
  }
  return false;
}

function extractYouTubeVideoId(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("youtu.be")) {
      const id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
    }
    if (parsed.hostname.includes("youtube.com")) {
      const v = parsed.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split("/").filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === "embed" || p === "shorts");
      const candidate = embedIdx >= 0 ? parts[embedIdx + 1] : undefined;
      return candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)
        ? candidate
        : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function buildDeterministicRules(
  input: z.infer<typeof AdminCreateSchemeSchema>,
  todayIso: string
): RuleExpression {
  const predicates: AtomicPredicate[] = [];
  const sourceTitle = `${input.name} Official Guidelines`;
  const sourceUrl = input.officialPortalUrl;

  const pushRule = (
    id: string,
    fact: AtomicPredicate["fact"],
    op: AtomicPredicate["op"],
    value: AtomicPredicate["value"],
    summary: string
  ) => {
    predicates.push({
      id,
      fact,
      op,
      ...(value !== undefined ? { value } : {}),
      kind: "eligibility",
      citation: {
        clauseId: `ADMIN-${predicates.length + 1}`,
        summary,
        sourceTitle,
        sourceUrl,
        verifiedDate: todayIso,
      },
    });
  };

  const targetState =
    input.eligibility.state?.trim() ||
    (input.level === "state" ? input.state?.trim() : undefined);

  if (targetState) {
    pushRule(
      "state_match",
      "state",
      "eq",
      targetState,
      `Applicant must be a resident of ${targetState}.`
    );
  }

  if (input.eligibility.occupations && input.eligibility.occupations.length > 0) {
    if (input.eligibility.occupations.length === 1) {
      const occ = input.eligibility.occupations[0]!;
      pushRule(
        "occupation_match",
        "occupation",
        "eq",
        occ,
        `Applicant occupation must be ${occ}.`
      );
    } else {
      pushRule(
        "occupation_match",
        "occupation",
        "in",
        input.eligibility.occupations,
        `Applicant occupation must be one of: ${input.eligibility.occupations.join(", ")}.`
      );
    }
  }

  if (typeof input.eligibility.maxAnnualIncome === "number") {
    pushRule(
      "income_cap",
      "annual_family_income_inr",
      "lte",
      input.eligibility.maxAnnualIncome,
      `Annual family income must not exceed ₹${input.eligibility.maxAnnualIncome.toLocaleString("en-IN")}.`
    );
  }

  if (typeof input.eligibility.minAge === "number") {
    pushRule(
      "age_min",
      "age",
      "gte",
      input.eligibility.minAge,
      `Applicant age must be at least ${input.eligibility.minAge} years.`
    );
  }

  if (typeof input.eligibility.maxAge === "number") {
    pushRule(
      "age_max",
      "age",
      "lte",
      input.eligibility.maxAge,
      `Applicant age must be ${input.eligibility.maxAge} years or below.`
    );
  }

  if (input.eligibility.gender && input.eligibility.gender !== "any") {
    pushRule(
      "gender_match",
      "gender",
      "eq",
      input.eligibility.gender,
      `Applicant gender must be ${input.eligibility.gender}.`
    );
  }

  if (
    typeof input.eligibility.minDisabilityPct === "number" &&
    input.eligibility.minDisabilityPct > 0
  ) {
    pushRule(
      "has_disability_req",
      "has_disability",
      "is_true",
      undefined,
      "Applicant must have a certified disability."
    );
    pushRule(
      "disability_pct_min",
      "disability_percentage",
      "gte",
      input.eligibility.minDisabilityPct,
      `Certified disability percentage must be at least ${input.eligibility.minDisabilityPct}%.`
    );
  }

  if (input.eligibility.categories && input.eligibility.categories.length > 0) {
    const normalizedCategories = input.eligibility.categories.map((c) =>
      c.toLowerCase().replace("-", "_")
    );
    pushRule(
      "category_match",
      "category",
      "in",
      normalizedCategories,
      `Applicant must belong to category: ${input.eligibility.categories.join(", ")}.`
    );
  }

  if (input.eligibility.bplOnly) {
    pushRule(
      "bpl_req",
      "is_bpl",
      "is_true",
      undefined,
      "Applicant household must hold a BPL card."
    );
  }

  // Ensure at least one valid deterministic predicate exists
  if (predicates.length === 0) {
    pushRule(
      "age_basic",
      "age",
      "gte",
      0,
      "Open to eligible Indian citizens meeting scheme guidelines."
    );
  }

  return { all: predicates };
}

function hasValidAdminSecret(req: Request): boolean {
  const configured = process.env.ADMIN_TRIGGER_SECRET?.trim();
  const provided = req.headers.get("x-admin-secret")?.trim();
  if (!configured || !provided) return false;
  return timingSafeEqualString(provided, configured);
}

/**
 * POST /api/admin/schemes/create
 * Restricted strictly to verified admin accounts (e.g. adityakondekar2104@gmail.com)
 * or `x-admin-secret`. Creates an active scheme/scholarship in Neon Postgres so it
 * reflects immediately across all user dashboards, and runs the deterministic
 * `matchAndNotify()` dispatcher to alert all eligible subscribers.
 */
export async function POST(req: Request) {
  const secretOk = hasValidAdminSecret(req);
  let adminEmail = "admin-secret";

  if (!secretOk) {
    const user = await getSessionUser();
    if (!user) {
      return fail("UNAUTHORIZED", "Authentication required.", 401);
    }
    if (!isAdminEmail(user.email)) {
      return fail(
        "FORBIDDEN",
        "Administrator privileges are required to publish schemes.",
        403
      );
    }
    adminEmail = user.email;
  }

  const parsed = await parseBody(req, AdminCreateSchemeSchema);
  if (!parsed.ok) return parsed.response;

  const data = parsed.data;
  if (data.level === "state" && !data.state?.trim()) {
    return fail(
      "VALIDATION_ERROR",
      "State name is required for state-level schemes.",
      400
    );
  }
  if (data.deadlineType === "fixed" && !data.deadlineDate) {
    return fail(
      "VALIDATION_ERROR",
      "Deadline date (YYYY-MM-DD) is required for fixed deadlines.",
      400
    );
  }
  if (!isSafeCoverImageUrl(data.coverImageUrl)) {
    return fail(
      "INVALID_IMAGE",
      "Cover image must be a valid uploaded image (PNG/JPG/WEBP/SVG), illustration path, or https:// URL.",
      400
    );
  }

  const docs = getDocumentDag();
  const validDocIds = new Set(Object.keys(docs));
  const invalidDocs = data.requiredDocuments.filter((id) => !validDocIds.has(id));
  if (invalidDocs.length > 0) {
    return fail(
      "UNKNOWN_DOCUMENT",
      `Unknown required document id(s): ${invalidDocs.join(", ")}.`,
      400
    );
  }

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const slug = data.slug || slugifyName(data.name);

  // Determine next version if slug already exists
  const existingLatest = await prisma.scheme.findFirst({
    where: { slug },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const nextVersion = existingLatest ? existingLatest.version + 1 : 1;

  const rules = buildDeterministicRules(data, todayIso);
  const localizedNames = {
    hi: data.nameHi?.trim() || data.name,
    mr: data.nameMr?.trim() || data.name,
  };
  const deadline =
    data.deadlineType === "fixed"
      ? {
          type: "fixed" as const,
          date: data.deadlineDate,
          label: data.deadlineLabel?.trim() || `Apply by ${data.deadlineDate}`,
        }
      : {
          type: "rolling" as const,
          label: data.deadlineLabel?.trim() || "Open year-round",
        };

  const youtubeVideoId = extractYouTubeVideoId(data.youtubeUrl);

  const customMetadata = {
    ...(data.coverImageUrl ? { coverImageUrl: data.coverImageUrl } : {}),
    overview: data.overview,
    ...(data.applicationSteps && data.applicationSteps.length > 0
      ? { applicationSteps: data.applicationSteps }
      : {}),
    ...(data.youtubeUrl ? { youtubeUrl: data.youtubeUrl } : {}),
    ...(youtubeVideoId ? { youtubeVideoId } : {}),
    createdByAdmin: adminEmail,
  };

  // Validate full SchemeRuleDocument before persisting
  const candidateDoc = {
    slug,
    name: data.name,
    localizedNames,
    department: data.department,
    level: data.level,
    ...(data.level === "state" && data.state ? { state: data.state.trim() } : {}),
    version: nextVersion,
    lastVerifiedDate: todayIso,
    benefitSummary: data.benefitSummary,
    applicationMode: data.applicationMode,
    officialPortalUrl: data.officialPortalUrl,
    deadline,
    tags: data.tags,
    metadata: customMetadata,
    rules,
    requiredDocuments: data.requiredDocuments,
    alternativeSchemeSlugs: [],
  };

  const validated = createSchemeRuleDocumentSchema(validDocIds).safeParse(
    candidateDoc
  );
  if (!validated.success) {
    return fail(
      "VALIDATION_ERROR",
      validated.error.issues
        .map((i) => `${i.path.join(".") || "scheme"}: ${i.message}`)
        .join("; "),
      400
    );
  }

  const created = await prisma.scheme.create({
    data: {
      slug,
      name: data.name,
      localizedNames: localizedNames as Prisma.InputJsonValue,
      level: data.level,
      state: data.level === "state" ? data.state?.trim() ?? null : null,
      version: nextVersion,
      lastVerifiedDate: new Date(`${todayIso}T00:00:00.000Z`),
      rulesJson: rules as unknown as Prisma.InputJsonValue,
      documentsJson: data.requiredDocuments as Prisma.InputJsonValue,
      metadataJson: {
        department: data.department,
        benefitSummary: data.benefitSummary,
        applicationMode: data.applicationMode,
        officialPortalUrl: data.officialPortalUrl,
        deadline,
        tags: data.tags,
        alternativeSchemeSlugs: [],
        metadata: customMetadata,
      } as unknown as Prisma.InputJsonValue,
      isActive: true,
      publishedAt: now,
    },
  });

  const hydratedDoc = rowToSchemeDoc(created);

  let notificationSummary = null;
  if (data.notifyEligibleUsers) {
    try {
      // Ensure registered users who provided a phone number during signup
      // and have a profile are also synced into alert_subscriptions (unless opted out)
      // so eligible citizens receive alerts immediately when an admin publishes a scheme.
      const usersWithPhone = await prisma.user.findMany({
        where: { phoneE164: { not: null } },
        select: {
          phoneE164: true,
          name: true,
          profile: {
            select: { profileJson: true, preferencesJson: true },
          },
        },
        take: 250,
      });

      for (const u of usersWithPhone) {
        if (!u.phoneE164) continue;
        const existingSub = await prisma.alertSubscription.findUnique({
          where: { phoneE164: u.phoneE164 },
          select: { id: true, isActive: true, optedOutAt: true },
        });
        if (existingSub && (existingSub.optedOutAt || !existingSub.isActive)) {
          continue;
        }
        const rawProf =
          u.profile?.profileJson &&
          typeof u.profile.profileJson === "object" &&
          !Array.isArray(u.profile.profileJson)
            ? (u.profile.profileJson as Partial<DashboardProfile>)
            : {};
        const prefs =
          u.profile?.preferencesJson &&
          typeof u.profile.preferencesJson === "object" &&
          !Array.isArray(u.profile.preferencesJson)
            ? (u.profile.preferencesJson as { language?: string; role?: string })
            : {};
        const lang =
          prefs.language === "hi" || prefs.language === "mr"
            ? prefs.language
            : rawProf.language === "hi" || rawProf.language === "mr"
              ? rawProf.language
              : "en";
        const { facts } = profileToFacts({
          name: u.name,
          language: lang,
          role: prefs.role === "caregiver" ? "caregiver" : "self",
          ...rawProf,
        });
        if (Object.keys(facts).length === 0) continue;

        if (!existingSub) {
          await prisma.alertSubscription.create({
            data: {
              phoneE164: u.phoneE164,
              preferredLanguage: lang,
              caregiverMode: prefs.role === "caregiver",
              whatsappEnabled: true,
              smsEnabled: true,
              verifiedFactsJson: { facts } as unknown as Prisma.InputJsonValue,
              isActive: true,
            },
          });
        }
      }

      const origin = new URL(req.url).origin;
      notificationSummary = await matchAndNotify(
        {
          id: created.id,
          slug: created.slug,
          version: created.version,
          doc: hydratedDoc,
        },
        { appOrigin: origin, now }
      );
    } catch {
      // Never roll back the published scheme if an alert channel hiccups
      notificationSummary = {
        schemeSlug: created.slug,
        schemeVersion: created.version,
        subscribersEvaluated: 0,
        eligibleMatched: 0,
        sentCount: 0,
        failedCount: 0,
        skippedDuplicateCount: 0,
        notificationsSent: [],
      };
    }
  }

  return ok(
    {
      scheme: hydratedDoc,
      schemeId: created.id,
      publishedAt: created.publishedAt.toISOString(),
      notifications: notificationSummary,
    },
    { status: 201 }
  );
}
