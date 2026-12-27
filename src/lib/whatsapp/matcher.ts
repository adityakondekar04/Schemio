import { Prisma, type PrismaClient } from "@prisma/client";
import { buildActionPlan, evaluateScheme } from "@/lib/engine";
import {
  buildVerifiedPlanAudit,
  generateChecklistToken,
  unpackApprovedFactsJson,
} from "@/lib/plan/service";
import { prisma } from "@/lib/prisma";
import { getDocumentDag } from "@/lib/schemes/repository";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import { maskPhoneE164 } from "./phone";
import { getProvider, type WhatsAppProvider } from "./provider";
import {
  formatAlert,
  normalizeAlertLanguage,
  type AlertLanguage,
} from "./templates";

const DEFAULT_BATCH_CONCURRENCY = 10;

export interface MatchableSchemeRecord {
  id: string;
  slug: string;
  version: number;
  doc: SchemeRuleDocument;
}

export interface MatchNotificationSummary {
  subscriptionId: string;
  maskedPhone: string;
  language: AlertLanguage;
  status: "sent" | "simulated" | "failed" | "skipped" | "dry_run";
  providerMessageId?: string | null;
  notificationId?: string | null;
  checklistToken?: string | null;
  error?: string;
}

export interface MatchAndNotifyResult {
  schemeSlug: string;
  schemeVersion: number;
  isDemo: boolean;
  dryRun: boolean;
  subscribersEvaluated: number;
  eligibleMatched: number;
  sentCount: number;
  failedCount: number;
  skippedDuplicateCount: number;
  notificationsSent: MatchNotificationSummary[];
}

export interface ActiveSubscriptionRow {
  id: string;
  phoneE164: string;
  preferredLanguage: string;
  caregiverMode: boolean;
  verifiedFactsJson: unknown;
}

export interface MatcherDeps {
  client?: PrismaClient;
  provider?: WhatsAppProvider;
  appOrigin?: string;
  now?: Date;
  concurrency?: number;
  dryRun?: boolean;
  fetchPendingSubscriptions?: () => Promise<ActiveSubscriptionRow[]>;
  claimRow?: (input: {
    subscriptionId: string;
    schemeId: string;
    schemeVersion: number;
    providerName: string;
    matchedProofJson: unknown;
    messagePreview: string;
    now: Date;
  }) => Promise<string | null>;
  persistPlanSnapshot?: (input: {
    checklistToken: string;
    approvedFactsJson: unknown;
    schemeVersionsJson: unknown;
    verdictsTraceJson: unknown;
    actionPlansJson: unknown;
  }) => Promise<void>;
  finalizeNotification?: (input: {
    notificationId: string;
    status: "sent" | "simulated" | "failed";
    providerMessageId?: string | null;
    checklistToken?: string | null;
    sentAt?: Date | null;
    errorMessage?: string | null;
  }) => Promise<void>;
}

/**
 * Bounded-concurrency async worker pool preserving result ordering.
 * Errors are expected to be handled per item by `worker` so one failure never
 * aborts sibling items in the batch.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx]!, idx);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function resolveBaseUrl(override?: string): string {
  const candidate = override?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (candidate) {
    try {
      return new URL(candidate).origin;
    } catch {
      // Fall through
    }
  }
  return "http://localhost:3000";
}

function sanitizeErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code?: unknown }).code).replace(/[^\w-]/g, "");
    if (code) return `Provider error (${code})`;
  }
  return "WhatsApp delivery failed.";
}

function getLocalizedName(doc: SchemeRuleDocument, lang: AlertLanguage): string {
  if (lang === "hi" && doc.localizedNames.hi) return doc.localizedNames.hi;
  if (lang === "mr" && doc.localizedNames.mr) return doc.localizedNames.mr;
  return doc.name;
}

function isDemoScheme(doc: SchemeRuleDocument): boolean {
  return doc.metadata?.isDemo === true || doc.tags.includes("demo");
}

/**
 * Deterministic batch matcher & idempotent claim-first WhatsApp dispatcher.
 *
 * Guarantees:
 * - Only `verdict === "ELIGIBLE"` subscriptions ever receive a message
 *   (`INSUFFICIENT_INFO` and `INELIGIBLE` are strictly skipped).
 * - Atomic `INSERT ... ON CONFLICT DO NOTHING RETURNING id` prevents duplicate
 *   notifications even under concurrent triggers or `neon-http` without transactions.
 * - One failing delivery never aborts the rest of the batch.
 */
export async function matchAndNotify(
  scheme: MatchableSchemeRecord,
  deps: MatcherDeps = {}
): Promise<MatchAndNotifyResult> {
  const client = deps.client ?? prisma;
  const provider = deps.provider ?? getProvider();
  const appOrigin = resolveBaseUrl(deps.appOrigin);
  const now = deps.now ?? new Date();
  const dryRun = deps.dryRun ?? false;
  const concurrency = deps.concurrency ?? DEFAULT_BATCH_CONCURRENCY;
  const demo = isDemoScheme(scheme.doc);
  const docs = getDocumentDag();

  const statusCallbackUrl =
    provider.name === "twilio"
      ? `${appOrigin}/api/webhooks/whatsapp/status`
      : undefined;

  const subscriptions = deps.fetchPendingSubscriptions
    ? await deps.fetchPendingSubscriptions()
    : await client.alertSubscription.findMany({
        where: {
          isActive: true,
          notifications: {
            none: {
              schemeId: scheme.id,
              schemeVersion: scheme.version,
            },
          },
        },
        select: {
          id: true,
          phoneE164: true,
          preferredLanguage: true,
          caregiverMode: true,
          verifiedFactsJson: true,
        },
      });

  const claimRow =
    deps.claimRow ??
    (async (input) => {
      const inserted = await client.$queryRaw<Array<{ id: string }>>`
        INSERT INTO whatsapp_notifications
          (id, subscription_id, scheme_id, scheme_version, status, provider, matched_proof_json, message_preview, created_at)
        VALUES
          (gen_random_uuid(), ${input.subscriptionId}::uuid, ${input.schemeId}::uuid, ${input.schemeVersion}::int, 'queued', ${input.providerName}, ${JSON.stringify(input.matchedProofJson)}::jsonb, ${input.messagePreview}, ${input.now})
        ON CONFLICT (subscription_id, scheme_id, scheme_version) DO NOTHING
        RETURNING id
      `;
      return inserted[0]?.id ?? null;
    });

  const persistPlanSnapshot =
    deps.persistPlanSnapshot ??
    (async (input) => {
      await client.verifiedPlan.create({
        data: {
          checklistToken: input.checklistToken,
          approvedFactsJson: input.approvedFactsJson as Prisma.InputJsonValue,
          schemeVersionsJson: input.schemeVersionsJson as Prisma.InputJsonValue,
          verdictsTraceJson: input.verdictsTraceJson as Prisma.InputJsonValue,
          actionPlansJson: input.actionPlansJson as Prisma.InputJsonValue,
          approvedAt: now,
        },
      });
    });

  const finalizeNotification =
    deps.finalizeNotification ??
    (async (input) => {
      await client.whatsappNotification.update({
        where: { id: input.notificationId },
        data: {
          status: input.status,
          ...(input.providerMessageId !== undefined
            ? { providerMessageId: input.providerMessageId }
            : {}),
          ...(input.checklistToken !== undefined
            ? { checklistToken: input.checklistToken }
            : {}),
          ...(input.sentAt !== undefined ? { sentAt: input.sentAt } : {}),
          ...(input.errorMessage !== undefined
            ? { errorMessage: input.errorMessage }
            : {}),
        },
      });
    });

  let eligibleMatched = 0;
  let sentCount = 0;
  let failedCount = 0;
  let skippedDuplicateCount = 0;

  const outcomes = await runWithConcurrency(
    subscriptions,
    concurrency,
    async (sub): Promise<MatchNotificationSummary | null> => {
      const lang = normalizeAlertLanguage(sub.preferredLanguage);
      const maskedPhone = maskPhoneE164(sub.phoneE164);

      let facts;
      try {
        facts = unpackApprovedFactsJson(sub.verifiedFactsJson).facts;
      } catch {
        return null;
      }

      const evaluation = evaluateScheme(facts, scheme.doc);
      // Strict deterministic gate: only confirmed ELIGIBLE verdicts notify.
      if (evaluation.verdict !== "ELIGIBLE") {
        return null;
      }

      eligibleMatched += 1;

      const proofRules = evaluation.passed
        .slice(0, 2)
        .map((p) => p.predicate.citation.summary);
      const proofPayload = {
        verdict: evaluation.verdict,
        schemeSlug: scheme.slug,
        schemeVersion: scheme.version,
        verifiedDate: scheme.doc.lastVerifiedDate,
        isDemo: demo,
        passedPredicates: evaluation.passed.map((p) => ({
          id: p.predicate.id,
          fact: p.predicate.fact,
          clauseId: p.predicate.citation.clauseId,
          summary: p.predicate.citation.summary,
          sourceUrl: p.predicate.citation.sourceUrl,
          verifiedDate: p.predicate.citation.verifiedDate,
        })),
      };

      const actionPlan = buildActionPlan(scheme.doc, facts, docs, now);
      const firstStepZero = actionPlan.steps.find(
        (s) => s.isStepZero && s.status !== "completed"
      );

      const checklistToken = generateChecklistToken();
      const planUrl = `${appOrigin}/plan/${checklistToken}`;
      const message = formatAlert({
        lang,
        schemeName: getLocalizedName(scheme.doc, lang),
        benefitSummary: scheme.doc.benefitSummary,
        proofRules,
        mode: scheme.doc.applicationMode,
        stepZero: firstStepZero?.name ?? null,
        planUrl,
        isDemo: demo,
        verifiedDate: scheme.doc.lastVerifiedDate,
      });

      if (dryRun) {
        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: "dry_run",
        };
      }

      let notificationId: string | null = null;
      try {
        notificationId = await claimRow({
          subscriptionId: sub.id,
          schemeId: scheme.id,
          schemeVersion: scheme.version,
          providerName: provider.name,
          matchedProofJson: proofPayload,
          messagePreview: message,
          now,
        });
      } catch (err) {
        failedCount += 1;
        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: "failed",
          error: sanitizeErrorMessage(err),
        };
      }

      if (!notificationId) {
        skippedDuplicateCount += 1;
        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: "skipped",
        };
      }

      // Persist the fresh single-scheme snapshot for the deep link only after
      // winning the idempotency claim.
      try {
        const audit = buildVerifiedPlanAudit({
          approvedFacts: facts,
          schemes: [scheme.doc],
          docs,
          language: lang,
          caregiverMode: sub.caregiverMode,
          now,
        });
        await persistPlanSnapshot({
          checklistToken,
          approvedFactsJson: audit.approvedFactsPayload,
          schemeVersionsJson: audit.schemeVersions,
          verdictsTraceJson: audit.verdictsTrace,
          actionPlansJson: audit.actionPlans,
        });
      } catch (err) {
        failedCount += 1;
        await finalizeNotification({
          notificationId,
          status: "failed",
          errorMessage: sanitizeErrorMessage(err),
        }).catch(() => {});
        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: "failed",
          notificationId,
          error: sanitizeErrorMessage(err),
        };
      }

      try {
        const sendResult = await provider.send(
          sub.phoneE164,
          message,
          statusCallbackUrl
        );
        const finalStatus =
          sendResult.status === "simulated" ? "simulated" : "sent";
        sentCount += 1;

        await finalizeNotification({
          notificationId,
          status: finalStatus,
          providerMessageId: sendResult.id,
          checklistToken,
          sentAt: now,
          errorMessage: null,
        });

        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: finalStatus,
          providerMessageId: sendResult.id,
          notificationId,
          checklistToken,
        };
      } catch (err) {
        failedCount += 1;
        const sanitized = sanitizeErrorMessage(err);
        await finalizeNotification({
          notificationId,
          status: "failed",
          checklistToken,
          errorMessage: sanitized,
        }).catch(() => {});
        return {
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          status: "failed",
          notificationId,
          error: sanitized,
        };
      }
    }
  );

  return {
    schemeSlug: scheme.slug,
    schemeVersion: scheme.version,
    isDemo: demo,
    dryRun,
    subscribersEvaluated: subscriptions.length,
    eligibleMatched,
    sentCount,
    failedCount,
    skippedDuplicateCount,
    notificationsSent: outcomes.filter(
      (item): item is MatchNotificationSummary => item !== null
    ),
  };
}
