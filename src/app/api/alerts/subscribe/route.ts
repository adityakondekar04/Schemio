import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { isValidChecklistToken, unpackApprovedFactsJson } from "@/lib/plan/service";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";
import { maskPhoneE164, normalizeE164 } from "@/lib/whatsapp/phone";
import { getProvider } from "@/lib/whatsapp/provider";
import { formatWelcome, normalizeAlertLanguage } from "@/lib/whatsapp/templates";
import { buildSandboxJoinUrl } from "@/lib/whatsapp/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUBSCRIBE_MAX_PER_HOUR = 5;
const ONE_HOUR_MS = 60 * 60 * 1000;

const SubscribeSchema = z.object({
  planToken: z.string().min(10, "A verified plan token is required."),
  phone: z.string().min(1, "Enter a valid WhatsApp phone number."),
  language: z.enum(["en", "hi", "mr"]).optional(),
  consent: z.literal(true, {
    message: "Explicit consent is required to enable WhatsApp alerts.",
  }),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = limit(`alerts:subscribe:ip:${ip}`, SUBSCRIBE_MAX_PER_HOUR, ONE_HOUR_MS);
  if (!ipLimit.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many alert subscription requests. Please wait and try again.",
      429,
      { headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } }
    );
  }

  const parsed = await parseBody(req, SubscribeSchema);
  if (!parsed.ok) return parsed.response;

  if (!isValidChecklistToken(parsed.data.planToken)) {
    return fail("INVALID_PLAN_TOKEN", "Invalid verified plan link.", 400);
  }

  const phoneE164 = normalizeE164(parsed.data.phone);
  if (!phoneE164) {
    return fail(
      "INVALID_PHONE",
      "Enter a valid phone number (e.g. +91 98765 43210).",
      422
    );
  }

  const phoneLimit = limit(
    `alerts:subscribe:phone:${phoneE164}`,
    SUBSCRIBE_MAX_PER_HOUR,
    ONE_HOUR_MS
  );
  if (!phoneLimit.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many requests for this phone number. Please try again later.",
      429,
      { headers: { "Retry-After": String(phoneLimit.retryAfterSeconds) } }
    );
  }

  const plan = await prisma.verifiedPlan.findUnique({
    where: { checklistToken: parsed.data.planToken },
    select: {
      id: true,
      userId: true,
      approvedFactsJson: true,
    },
  });

  if (!plan) {
    return fail(
      "PLAN_NOT_FOUND",
      "Approve your plan in Co-Pilot before subscribing to alerts.",
      404
    );
  }

  // If the plan belongs to a user account, ensure the caller is signed in as that owner
  // (anonymous plans created before login remain subscribable via their capability token).
  if (plan.userId) {
    const user = await getSessionUser();
    if (user && user.id !== plan.userId) {
      return fail("FORBIDDEN", "This plan belongs to another account.", 403);
    }
  }

  const unpacked = unpackApprovedFactsJson(plan.approvedFactsJson);
  const preferredLanguage = normalizeAlertLanguage(
    parsed.data.language ?? unpacked.language
  );
  const now = new Date();

  const subscription = await prisma.alertSubscription.upsert({
    where: { phoneE164 },
    create: {
      phoneE164,
      preferredLanguage,
      caregiverMode: unpacked.caregiverMode,
      verifiedFactsJson: unpacked.facts as Prisma.InputJsonValue,
      verifiedPlanId: plan.id,
      consentGivenAt: now,
      isActive: true,
      optedOutAt: null,
    },
    update: {
      preferredLanguage,
      caregiverMode: unpacked.caregiverMode,
      verifiedFactsJson: unpacked.facts as Prisma.InputJsonValue,
      verifiedPlanId: plan.id,
      consentGivenAt: now,
      isActive: true,
      optedOutAt: null,
    },
    select: {
      id: true,
      preferredLanguage: true,
      isActive: true,
    },
  });

  const provider = getProvider();
  let welcomeMessageStatus: "sent" | "simulated" | "failed" = "simulated";
  let retryHint: string | undefined;

  try {
    const welcomeText = formatWelcome(preferredLanguage);
    const sendRes = await provider.send(phoneE164, welcomeText);
    welcomeMessageStatus =
      sendRes.status === "simulated" ? "simulated" : "sent";
  } catch {
    welcomeMessageStatus = "failed";
    retryHint =
      "Your subscription is saved. If you use Twilio Sandbox, send the join code on WhatsApp and try again.";
  }

  console.info("[schemio/alerts/subscribe]", {
    phone: maskPhoneE164(phoneE164),
    provider: provider.name,
    welcomeMessageStatus,
    language: preferredLanguage,
  });

  return ok(
    {
      subscriptionId: subscription.id,
      maskedPhone: maskPhoneE164(phoneE164),
      language: preferredLanguage,
      provider: provider.name,
      welcomeMessageStatus,
      ...(retryHint ? { retryHint } : {}),
      sandboxJoinUrl: buildSandboxJoinUrl(),
      sandboxJoinCode: process.env.TWILIO_SANDBOX_JOIN_CODE?.trim() || null,
    },
    { status: 201 }
  );
}
