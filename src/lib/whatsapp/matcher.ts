import { Prisma, type PrismaClient } from "@prisma/client";
import { buildActionPlan, evaluateScheme } from "@/lib/engine";
import {
  buildVerifiedPlanAudit,
  generateChecklistToken,
  unpackApprovedFactsJson,
} from "@/lib/plan/service";
import { prisma } from "@/lib/prisma";
import { getDocumentDag } from "@/lib/schemes/repository";
import { getSmsProvider, type SmsProvider } from "@/lib/sms/provider";
import { formatSmsAlert } from "@/lib/sms/templates";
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

export type AlertChannel = "whatsapp" | "sms";

export interface MatchNotificationSummary {
  subscriptionId: string;
  maskedPhone: string;
  language: AlertLanguage;
  channel: AlertChannel;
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
  whatsappEnabled?: boolean;
  smsEnabled?: boolean;
  verifiedFactsJson: unknown;
}

export interface MatcherDeps {
  client?: PrismaClient;
  provider?: WhatsAppProvider;
  smsProvider?: SmsProvider;
  appOrigin?: string;
  now?: Date;
  concurrency?: number;
  dryRun?: boolean;
  fetchPendingSubscriptions?: () => Promise<ActiveSubscriptionRow[]>;
  claimRow?: (input: {
    subscriptionId: string;
    schemeId: string;
    schemeVersion: number;
    channel: AlertChannel;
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

function sanitizeErrorMessage(err: unknown, channel: AlertChannel = "whatsapp"): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code?: unknown }).code).replace(/[^\w-]/g, "");
    if (code) return `Provider error (${code})`;
  }
  return channel === "sms" ? "SMS delivery failed." : "WhatsApp delivery failed.";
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
  const smsProvider = deps.smsProvider ?? getSmsProvider();
  const appOrigin = resolveBaseUrl(deps.appOrigin);
  const now = deps.now ?? new Date();
  const dryRun = deps.dryRun ?? false;
  const concurrency = deps.concurrency ?? DEFAULT_BATCH_CONCURRENCY;
  const demo = isDemoScheme(scheme.doc);
  const docs = getDocumentDag();

  const isPublicHttpsCallback =
    appOrigin.startsWith("https://") &&
    !appOrigin.includes("localhost") &&
    !appOrigin.includes("127.0.0.1");

  const whatsappStatusCallbackUrl =
    provider.name === "twilio" && isPublicHttpsCallback
      ? `${appOrigin}/api/webhooks/whatsapp/status`
      : undefined;
  const smsStatusCallbackUrl =
    smsProvider.name === "twilio" && isPublicHttpsCallback
      ? `${appOrigin}/api/webhooks/sms/status`
      : undefined;

  const subscriptions = deps.fetchPendingSubscriptions
    ? await deps.fetchPendingSubscriptions()
    : await client.alertSubscription.findMany({
        where: {
          isActive: true,
        },
        select: {
          id: true,
          phoneE164: true,
          preferredLanguage: true,
          caregiverMode: true,
          whatsappEnabled: true,
          smsEnabled: true,
          verifiedFactsJson: true,
        },
      });

  const claimRow =
    deps.claimRow ??
    (async (input) => {
      const inserted = await client.$queryRaw<Array<{ id: string }>>`
        INSERT INTO whatsapp_notifications
          (id, subscription_id, scheme_id, scheme_version, channel, status, provider, matched_proof_json, message_preview, created_at)
        VALUES
          (gen_random_uuid(), ${input.subscriptionId}::uuid, ${input.schemeId}::uuid, ${input.schemeVersion}::int, ${input.channel}, 'queued', ${input.providerName}, ${JSON.stringify(input.matchedProofJson)}::jsonb, ${input.messagePreview}, ${input.now})
        ON CONFLICT (subscription_id, scheme_id, scheme_version, channel) DO NOTHING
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
    async (sub): Promise<MatchNotificationSummary[]> => {
      const lang = normalizeAlertLanguage(sub.preferredLanguage);
      const maskedPhone = maskPhoneE164(sub.phoneE164);

      const channels: AlertChannel[] = [];
      if (sub.smsEnabled === true) channels.push("sms");
      if (sub.whatsappEnabled ?? true) channels.push("whatsapp");
      if (channels.length === 0) return [];

      let facts;
      try {
        facts = unpackApprovedFactsJson(sub.verifiedFactsJson).facts;
      } catch {
        return [];
      }

      const evaluation = evaluateScheme(facts, scheme.doc);
      // Strict deterministic gate: only confirmed ELIGIBLE verdicts notify.
      if (evaluation.verdict !== "ELIGIBLE") {
        return [];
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
      const localizedName = getLocalizedName(scheme.doc, lang);

      if (dryRun) {
        return channels.map((channel) => ({
          subscriptionId: sub.id,
          maskedPhone,
          language: lang,
          channel,
          status: "dry_run",
        }));
      }

      let planPersisted = false;
      const channelResults: MatchNotificationSummary[] = [];

      for (const channel of channels) {
        const activeProvider = channel === "sms" ? smsProvider : provider;
        const callbackUrl =
          channel === "sms" ? smsStatusCallbackUrl : whatsappStatusCallbackUrl;
        const message =
          channel === "sms"
            ? formatSmsAlert({
                lang,
                schemeName: localizedName,
                benefitSummary: scheme.doc.benefitSummary,
                planUrl,
                isDemo: demo,
              })
            : formatAlert({
                lang,
                schemeName: localizedName,
                benefitSummary: scheme.doc.benefitSummary,
                proofRules,
                mode: scheme.doc.applicationMode,
                stepZero: firstStepZero?.name ?? null,
                planUrl,
                isDemo: demo,
                verifiedDate: scheme.doc.lastVerifiedDate,
              });

        let notificationId: string | null = null;
        try {
          notificationId = await claimRow({
            subscriptionId: sub.id,
            schemeId: scheme.id,
            schemeVersion: scheme.version,
            channel,
            providerName: activeProvider.name,
            matchedProofJson: proofPayload,
            messagePreview: message,
            now,
          });
        } catch (err) {
          failedCount += 1;
          channelResults.push({
            subscriptionId: sub.id,
            maskedPhone,
            language: lang,
            channel,
            status: "failed",
            error: sanitizeErrorMessage(err, channel),
          });
          continue;
        }

        if (!notificationId) {
          skippedDuplicateCount += 1;
          channelResults.push({
            subscriptionId: sub.id,
            maskedPhone,
            language: lang,
            channel,
            status: "skipped",
          });
          continue;
        }

        // Persist the shared single-scheme snapshot once after winning at least one claim.
        if (!planPersisted) {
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
            planPersisted = true;
          } catch (err) {
            failedCount += 1;
            const errMsg = sanitizeErrorMessage(err, channel);
            await finalizeNotification({
              notificationId,
              status: "failed",
              errorMessage: errMsg,
            }).catch(() => {});
            channelResults.push({
              subscriptionId: sub.id,
              maskedPhone,
              language: lang,
              channel,
              status: "failed",
              notificationId,
              error: errMsg,
            });
            continue;
          }
        }

        try {
          const sendResult = await activeProvider.send(
            sub.phoneE164,
            message,
            callbackUrl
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

          channelResults.push({
            subscriptionId: sub.id,
            maskedPhone,
            language: lang,
            channel,
            status: finalStatus,
            providerMessageId: sendResult.id,
            notificationId,
            checklistToken,
          });
        } catch (err) {
          failedCount += 1;
          const sanitized = sanitizeErrorMessage(err, channel);
          await finalizeNotification({
            notificationId,
            status: "failed",
            checklistToken,
            errorMessage: sanitized,
          }).catch(() => {});
          channelResults.push({
            subscriptionId: sub.id,
            maskedPhone,
            language: lang,
            channel,
            status: "failed",
            notificationId,
            error: sanitized,
          });
        }
      }

      return channelResults;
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
    notificationsSent: outcomes.flat(),
  };
}
