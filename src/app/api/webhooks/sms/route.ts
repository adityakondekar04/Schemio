import { prisma } from "@/lib/prisma";
import {
  formatSmsHelpReply,
  formatSmsOptOutConfirmation,
} from "@/lib/sms/templates";
import { maskPhoneE164, normalizeE164 } from "@/lib/whatsapp/phone";
import {
  buildTwimlMessage,
  isStopCommand,
  normalizeAlertLanguage,
} from "@/lib/whatsapp/templates";
import { validateTwilioSignature } from "@/lib/whatsapp/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function twimlResponse(message?: string): Response {
  const xml = message
    ? buildTwimlMessage(message)
    : `<?xml version="1.0" encoding="UTF-8"?><Response/>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Inbound Twilio SMS webhook (`POST /api/webhooks/sms`).
 * Verifies `X-Twilio-Signature`, handles EN/HI/MR STOP opt-outs on the SMS
 * channel, and disables the overall subscription when no channel remains active.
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

  const phoneE164 = normalizeE164(params.From ?? "");
  const body = params.Body ?? "";

  if (!phoneE164) {
    return twimlResponse();
  }

  const subscription = await prisma.alertSubscription.findUnique({
    where: { phoneE164 },
    select: {
      id: true,
      preferredLanguage: true,
      whatsappEnabled: true,
      smsEnabled: true,
      isActive: true,
    },
  });

  const lang = normalizeAlertLanguage(subscription?.preferredLanguage);

  if (isStopCommand(body)) {
    if (subscription) {
      const stillActive = subscription.whatsappEnabled;
      await prisma.alertSubscription.update({
        where: { id: subscription.id },
        data: {
          smsEnabled: false,
          ...(stillActive
            ? {}
            : { isActive: false, optedOutAt: new Date() }),
        },
      });
    }

    console.info("[schemio/webhooks/sms]", {
      command: "opt_out",
      phone: maskPhoneE164(phoneE164),
    });

    return twimlResponse(formatSmsOptOutConfirmation(lang));
  }

  return twimlResponse(formatSmsHelpReply(lang));
}
