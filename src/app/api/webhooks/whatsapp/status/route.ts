import { prisma } from "@/lib/prisma";
import { getWhatsAppProviderMode } from "@/lib/whatsapp/provider";
import {
  canTransitionDeliveryStatus,
  normalizeTwilioStatus,
} from "@/lib/whatsapp/status";
import { validateTwilioSignature } from "@/lib/whatsapp/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function parseFormParams(req: Request): Promise<Record<string, string>> {
  const rawBody = await req.text();
  const search = new URLSearchParams(rawBody);
  const params: Record<string, string> = {};
  for (const [k, v] of search.entries()) {
    params[k] = v;
  }
  return params;
}

export async function POST(req: Request) {
  const params = await parseFormParams(req);

  if (getWhatsAppProviderMode() !== "mock") {
    if (!validateTwilioSignature(req, params)) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  const messageSid = params.MessageSid?.trim();
  const mappedStatus = normalizeTwilioStatus(params.MessageStatus);
  if (!messageSid || !mappedStatus) {
    return new Response(null, { status: 200 });
  }

  const existing = await prisma.whatsappNotification.findFirst({
    where: { providerMessageId: messageSid },
    select: { id: true, status: true },
  });

  if (!existing) {
    // Ignore unknown SIDs cleanly per Twilio webhook contract
    return new Response(null, { status: 200 });
  }

  if (!canTransitionDeliveryStatus(existing.status, mappedStatus)) {
    return new Response(null, { status: 200 });
  }

  await prisma.whatsappNotification.update({
    where: { id: existing.id },
    data: {
      status: mappedStatus,
      ...(mappedStatus === "failed" || mappedStatus === "undelivered"
        ? {
            errorMessage: params.ErrorCode
              ? `Twilio delivery error (${params.ErrorCode.replace(/[^\w-]/g, "")})`
              : "Twilio delivery failed.",
          }
        : {}),
    },
  });

  return new Response(null, { status: 200 });
}
