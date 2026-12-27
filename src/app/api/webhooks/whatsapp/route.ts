import { prisma } from "@/lib/prisma";
import { maskPhoneE164, stripWhatsAppPrefix } from "@/lib/whatsapp/phone";
import { getWhatsAppProviderMode } from "@/lib/whatsapp/provider";
import {
  buildTwimlMessage,
  formatHelpReply,
  formatOptOutConfirmation,
  isStopCommand,
  normalizeAlertLanguage,
} from "@/lib/whatsapp/templates";
import { validateTwilioSignature } from "@/lib/whatsapp/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function twimlResponse(message: string, status = 200): Response {
  return new Response(buildTwimlMessage(message), {
    status,
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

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

  // Enforce X-Twilio-Signature unless explicitly running in local mock mode.
  if (getWhatsAppProviderMode() !== "mock") {
    if (!validateTwilioSignature(req, params)) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  const fromE164 = stripWhatsAppPrefix(params.From);
  const body = params.Body ?? "";

  if (!fromE164) {
    return twimlResponse(formatHelpReply("en"), 200);
  }

  const existing = await prisma.alertSubscription.findUnique({
    where: { phoneE164: fromE164 },
    select: { id: true, preferredLanguage: true, isActive: true },
  });

  const lang = normalizeAlertLanguage(existing?.preferredLanguage);

  if (isStopCommand(body)) {
    if (existing?.isActive) {
      await prisma.alertSubscription.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          optedOutAt: new Date(),
        },
      });
    }
    console.info("[schemio/webhooks/whatsapp]", {
      event: "opt_out",
      phone: maskPhoneE164(fromE164),
      found: Boolean(existing),
    });
    return twimlResponse(formatOptOutConfirmation(lang), 200);
  }

  return twimlResponse(formatHelpReply(lang), 200);
}
