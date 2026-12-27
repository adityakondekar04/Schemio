import twilio from "twilio";
import type { WhatsAppProvider, WhatsAppSendResult } from "./provider";

const DEFAULT_SANDBOX_NUMBER = "14155238886";

/**
 * Extracts the bare digits of the configured Twilio WhatsApp sender number
 * (e.g. `whatsapp:+14155238886` -> `14155238886`).
 */
export function getSandboxWhatsAppNumber(): string {
  const from = process.env.TWILIO_WHATSAPP_FROM?.trim() ?? "";
  const digits = from.replace(/^whatsapp:/i, "").replace(/[^\d]/g, "");
  return digits || DEFAULT_SANDBOX_NUMBER;
}

/**
 * Builds the click-to-join WhatsApp Sandbox deep link using the number from
 * `TWILIO_WHATSAPP_FROM` and keyword from `TWILIO_SANDBOX_JOIN_CODE`.
 */
export function buildSandboxJoinUrl(): string {
  const number = getSandboxWhatsAppNumber();
  const joinCode = process.env.TWILIO_SANDBOX_JOIN_CODE?.trim() ?? "";
  if (!joinCode) {
    return `https://wa.me/${number}`;
  }
  return `https://wa.me/${number}?text=${encodeURIComponent(joinCode)}`;
}

/**
 * Builds the canonical public webhook URL Twilio signed against.
 * Prefers `x-forwarded-proto` / `x-forwarded-host` behind reverse proxies/tunnels,
 * falling back to `NEXT_PUBLIC_APP_URL` + request path and query.
 */
export function resolveCanonicalWebhookUrl(req: Request): string {
  const reqUrl = new URL(req.url);
  const pathWithQuery = `${reqUrl.pathname}${reqUrl.search}`;

  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost && forwardedProto) {
    return `${forwardedProto}://${forwardedHost}${pathWithQuery}`;
  }

  const configuredBase = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredBase) {
    try {
      return new URL(pathWithQuery, configuredBase).toString();
    } catch {
      // Fall back to request URL
    }
  }

  return reqUrl.toString();
}

/**
 * Validates Twilio's `X-Twilio-Signature` HMAC-SHA1 header over the exact
 * canonical webhook URL and form-urlencoded parameters.
 */
export function validateTwilioSignature(
  req: Request,
  params: Record<string, string>,
  options?: { authTokenOverride?: string; urlOverride?: string }
): boolean {
  const authToken =
    options?.authTokenOverride ?? process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  const signature = req.headers.get("x-twilio-signature")?.trim() ?? "";
  if (!authToken || !signature) return false;

  const url = options?.urlOverride ?? resolveCanonicalWebhookUrl(req);
  try {
    return twilio.validateRequest(authToken, signature, url, params);
  } catch {
    return false;
  }
}

export class TwilioWhatsAppProvider implements WhatsAppProvider {
  readonly name = "twilio" as const;

  private readonly client: ReturnType<typeof twilio>;
  private readonly from: string;

  constructor(options?: {
    accountSid?: string;
    authToken?: string;
    from?: string;
  }) {
    const accountSid =
      options?.accountSid ?? process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
    const authToken =
      options?.authToken ?? process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
    const from = options?.from ?? process.env.TWILIO_WHATSAPP_FROM?.trim() ?? "";

    if (!accountSid || !authToken || !from) {
      throw new Error(
        "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM are required when WHATSAPP_PROVIDER=twilio."
      );
    }

    this.client = twilio(accountSid, authToken);
    this.from = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  }

  async send(
    toE164: string,
    body: string,
    statusCallback?: string
  ): Promise<WhatsAppSendResult> {
    const message = await this.client.messages.create({
      from: this.from,
      to: `whatsapp:${toE164}`,
      body,
      ...(statusCallback ? { statusCallback } : {}),
    });

    return {
      id: message.sid,
      status: message.status ?? "sent",
    };
  }
}
