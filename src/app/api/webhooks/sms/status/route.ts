import { prisma } from "@/lib/prisma";
import {
  canTransitionDeliveryStatus,
  normalizeTwilioStatus,
} from "@/lib/whatsapp/status";
import { validateTwilioSignature } from "@/lib/whatsapp/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Twilio SMS delivery status callback (`POST /api/webhooks/sms/status`).
 * Validates `X-Twilio-Signature` and applies monotonic state transitions.
 */
export async function POST(req: Request) {
  const rawBody = await req.text();
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(rawBody).entries()) {
    params[key] = value;
  }

  if (!validateTwilioSignature(req, params)) {
    return new Response("Forbidden", { status: 403 });
  }

  const messageSid = params.MessageSid?.trim() ?? "";
  const mappedStatus = normalizeTwilioStatus(params.MessageStatus);
  const errorCode = params.ErrorCode?.trim() || null;

  if (!messageSid || !mappedStatus) {
    return new Response("OK", { status: 200 });
  }

  const existing = await prisma.whatsappNotification.findFirst({
    where: { providerMessageId: messageSid },
    select: {
      id: true,
      status: true,
      sentAt: true,
    },
  });

  if (!existing) {
    return new Response("OK", { status: 200 });
  }

  if (!canTransitionDeliveryStatus(existing.status, mappedStatus)) {
    return new Response("OK", { status: 200 });
  }

  await prisma.whatsappNotification.update({
    where: { id: existing.id },
    data: {
      status: mappedStatus,
      ...(mappedStatus === "sent" && !existing.sentAt
        ? { sentAt: new Date() }
        : {}),
      ...(mappedStatus === "failed" || mappedStatus === "undelivered"
        ? {
            errorMessage: errorCode
              ? `Twilio SMS error (${errorCode.replace(/[^\w-]/g, "")})`
              : "Twilio SMS delivery failed.",
          }
        : {}),
    },
  });

  return new Response("OK", { status: 200 });
}
