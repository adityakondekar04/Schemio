import { randomBytes } from "node:crypto";
import type { WhatsAppProvider, WhatsAppSendResult } from "./provider";

/**
 * Local in-memory / no-network provider used when `WHATSAPP_PROVIDER=mock`
 * (or when Twilio credentials are not configured).
 */
export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = "mock" as const;

  async send(
    _toE164: string,
    _body: string,
    _statusCallback?: string
  ): Promise<WhatsAppSendResult> {
    const id = `MOCK-${randomBytes(8).toString("hex").toUpperCase()}`;
    return {
      id,
      status: "simulated",
    };
  }
}
