import { Prisma } from "@prisma/client";
import { z } from "zod";
import { timingSafeEqualHex } from "@/lib/auth/crypto";
import { mergeProfilePatch, type StoredPreferences } from "@/lib/auth/schemas";
import { factsToProfilePatch } from "@/lib/facts/factsToProfile";
import { getSessionUser } from "@/lib/auth/session";
import { hydrateChatState } from "@/lib/chat/state";
import { withAdvisoryLock } from "@/lib/db/locks";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import {
  buildPlanUrl,
  buildVerifiedPlanAudit,
  computeFactsDigest,
  generateChecklistToken,
  resolveActiveSchemesForPlan,
  stripPiiFromFacts,
  unpackApprovedFactsJson,
} from "@/lib/plan/service";
import { limit } from "@/lib/rate-limit";
import { getDocumentDag } from "@/lib/schemes/repository";
import { UserProfileFactsSchema } from "@/lib/types/facts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APPROVE_MAX_PER_MIN = 10;
const ONE_MINUTE_MS = 60_000;

const ApprovePlanSchema = z.object({
  sessionId: z.string().uuid("sessionId must be a valid UUID."),
  approvedFacts: UserProfileFactsSchema,
  confirmed: z.literal(true, {
    error: "Please confirm that your details are accurate before approving.",
  }),
});

/**
 * POST /api/plan/approve
 *
 * Human-in-the-loop approval gate:
 * - Enforces explicit checkbox confirmation (`confirmed: true`).
 * - Serializes concurrent approvals per session via `pg_advisory_xact_lock`.
 * - Idempotently replays the existing capability token when approved facts match.
 * - Always recomputes eligibility & DAG action plans deterministically on the server.
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = limit(`plan:approve:${ip}`, APPROVE_MAX_PER_MIN, ONE_MINUTE_MS);
  if (!rl.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many approval requests. Please wait a minute and try again.",
      429,
      { headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const parsed = await parseBody(req, ApprovePlanSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { sessionId, approvedFacts } = parsed.data;
  const cleanFacts = stripPiiFromFacts(approvedFacts);
  const incomingDigest = computeFactsDigest(cleanFacts);
  const user = await getSessionUser();
  const [schemes, docs] = await Promise.all([
    resolveActiveSchemesForPlan(),
    Promise.resolve(getDocumentDag()),
  ]);
  const now = new Date();

  const result = await withAdvisoryLock("plan_approve", sessionId, async (tx) => {
    const session = await tx.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        language: true,
        caregiverMode: true,
        factsJson: true,
        provenanceJson: true,
        messagesJson: true,
        evaluationSnapshotJson: true,
        status: true,
      },
    });

    if (!session) {
      return { kind: "not_found" as const };
    }

    if (session.userId) {
      if (!user) {
        return { kind: "unauthorized" as const };
      }
      if (user.id !== session.userId) {
        return { kind: "forbidden" as const };
      }
    }

    // Idempotency check: reuse existing plan if identical facts were already approved
    const latestPlan = await tx.verifiedPlan.findFirst({
      where: { sessionId: session.id },
      orderBy: { approvedAt: "desc" },
      select: {
        id: true,
        checklistToken: true,
        approvedFactsJson: true,
        approvedAt: true,
      },
    });

    if (latestPlan) {
      const existingUnpacked = unpackApprovedFactsJson(
        latestPlan.approvedFactsJson
      );
      if (timingSafeEqualHex(existingUnpacked.digest, incomingDigest)) {
        return {
          kind: "replay" as const,
          planId: latestPlan.id,
          checklistToken: latestPlan.checklistToken,
          approvedAt: latestPlan.approvedAt.toISOString(),
        };
      }
    }

    const hydrated = hydrateChatState(session);
    const audit = buildVerifiedPlanAudit({
      approvedFacts: cleanFacts,
      priorProvenance: hydrated.provenance,
      schemes,
      docs,
      language: hydrated.language,
      caregiverMode: hydrated.caregiverMode,
      now,
    });

    const checklistToken = generateChecklistToken();

    const created = await tx.verifiedPlan.create({
      data: {
        checklistToken,
        sessionId: session.id,
        userId: session.userId ?? user?.id ?? null,
        approvedFactsJson:
          audit.approvedFactsPayload as unknown as Prisma.InputJsonValue,
        schemeVersionsJson:
          audit.schemeVersions as unknown as Prisma.InputJsonValue,
        verdictsTraceJson:
          audit.verdictsTrace as unknown as Prisma.InputJsonValue,
        actionPlansJson: audit.actionPlans as unknown as Prisma.InputJsonValue,
        approvedAt: now,
      },
      select: {
        id: true,
        approvedAt: true,
      },
    });

    await tx.session.update({
      where: { id: session.id },
      data: {
        factsJson: cleanFacts as unknown as Prisma.InputJsonValue,
        provenanceJson: audit.approvedFactsPayload
          .provenance as unknown as Prisma.InputJsonValue,
        status: "approved",
      },
    });

    // Persist explicitly approved self-profile facts back into UserProfile so
    // future chats and Dashboard remember verified facts automatically.
    const ownerUserId = session.userId ?? user?.id ?? null;
    if (ownerUserId && !hydrated.caregiverMode) {
      const profilePatch = factsToProfilePatch(cleanFacts);
      if (Object.keys(profilePatch).length > 0) {
        const existingProfileRow = await tx.userProfile.findUnique({
          where: { userId: ownerUserId },
          select: { profileJson: true, preferencesJson: true },
        });
        if (existingProfileRow) {
          const existingProfile =
            existingProfileRow.profileJson &&
            typeof existingProfileRow.profileJson === "object" &&
            !Array.isArray(existingProfileRow.profileJson)
              ? (existingProfileRow.profileJson as Record<string, unknown>)
              : {};
          const existingPrefs =
            existingProfileRow.preferencesJson &&
            typeof existingProfileRow.preferencesJson === "object" &&
            !Array.isArray(existingProfileRow.preferencesJson)
              ? (existingProfileRow.preferencesJson as Partial<StoredPreferences>)
              : {};
          const mergedProfile = mergeProfilePatch(
            existingProfile,
            existingPrefs,
            profilePatch
          );
          await tx.userProfile.update({
            where: { userId: ownerUserId },
            data: {
              profileJson: mergedProfile.profile as Prisma.InputJsonValue,
              preferencesJson:
                mergedProfile.preferences as unknown as Prisma.InputJsonValue,
              version: { increment: 1 },
            },
          });
        }
      }
    }

    return {
      kind: "created" as const,
      planId: created.id,
      checklistToken,
      approvedAt: created.approvedAt.toISOString(),
    };
  });

  if (result.kind === "not_found") {
    return fail("SESSION_NOT_FOUND", "Chat session not found.", 404);
  }
  if (result.kind === "unauthorized") {
    return fail(
      "UNAUTHORIZED",
      "Authentication required to approve this session.",
      401
    );
  }
  if (result.kind === "forbidden") {
    return fail("FORBIDDEN", "You do not have access to this session.", 403);
  }

  return ok(
    {
      planId: result.planId,
      checklistToken: result.checklistToken,
      auditTimestamp: result.approvedAt,
      planUrl: buildPlanUrl(result.checklistToken),
      idempotentReplay: result.kind === "replay",
    },
    { status: result.kind === "replay" ? 200 : 201 }
  );
}
