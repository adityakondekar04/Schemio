import twilio from "twilio";
import type { SmsProvider, SmsSendResult } from "./provider";

export class TwilioSmsProvider implements SmsProvider {
  readonly name = "twilio" as const;

  private readonly client: ReturnType<typeof twilio>;
  private readonly from?: string;
  private readonly messagingServiceSid?: string;

  constructor(options?: {
    accountSid?: string;
    authToken?: string;
    from?: string;
    messagingServiceSid?: string;
  }) {
    const accountSid =
      options?.accountSid ?? process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
    const authToken =
      options?.authToken ?? process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
    const from = options?.from ?? process.env.TWILIO_SMS_FROM?.trim() ?? "";
    const messagingServiceSid =
      options?.messagingServiceSid ??
      process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() ??
      "";

    if (!accountSid || !authToken || (!from && !messagingServiceSid)) {
      throw new Error(
        "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and either TWILIO_SMS_FROM or TWILIO_MESSAGING_SERVICE_SID are required when SMS_PROVIDER=twilio."
      );
    }

    this.client = twilio(accountSid, authToken);
    this.from = from ? from.replace(/^whatsapp:/i, "") : undefined;
    this.messagingServiceSid = messagingServiceSid || undefined;
  }

  async send(
    toE164: string,
    body: string,
    statusCallback?: string
  ): Promise<SmsSendResult> {
    const payload = {
      to: toE164.replace(/^whatsapp:/i, ""),
      body,
      ...(this.messagingServiceSid
        ? { messagingServiceSid: this.messagingServiceSid }
        : { from: this.from! }),
      ...(statusCallback ? { statusCallback } : {}),
    };

    const message = await this.client.messages.create(payload);

    return {
      id: message.sid,
      status: message.status ?? "sent",
    };
  }
}
