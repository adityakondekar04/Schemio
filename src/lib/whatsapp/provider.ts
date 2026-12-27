import { MockWhatsAppProvider } from "./mock";
import { TwilioWhatsAppProvider } from "./twilio";

export type WhatsAppProviderMode = "mock" | "twilio";

export interface WhatsAppSendResult {
  id: string;
  status: string;
}

export interface WhatsAppProvider {
  readonly name: WhatsAppProviderMode;
  send(
    toE164: string,
    body: string,
    statusCallback?: string
  ): Promise<WhatsAppSendResult>;
}

/**
 * Returns the configured WhatsApp provider mode (`twilio` | `mock`).
 * Defaults safely to `mock` when unset.
 */
export function getWhatsAppProviderMode(): WhatsAppProviderMode {
  const raw = process.env.WHATSAPP_PROVIDER?.trim().toLowerCase();
  if (raw === "twilio") return "twilio";
  return "mock";
}

export function getProvider(): WhatsAppProvider {
  if (getWhatsAppProviderMode() === "twilio") {
    return new TwilioWhatsAppProvider();
  }
  return new MockWhatsAppProvider();
}
