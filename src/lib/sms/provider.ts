import { MockSmsProvider } from "./mock";
import { TwilioSmsProvider } from "./twilio";

export type SmsProviderMode = "mock" | "twilio";

export interface SmsSendResult {
  id: string;
  status: string;
}

export interface SmsProvider {
  readonly name: SmsProviderMode;
  send(
    toE164: string,
    body: string,
    statusCallback?: string
  ): Promise<SmsSendResult>;
}

/**
 * Returns the configured SMS provider mode (`twilio` | `mock`).
 * Defaults safely to `mock` when unset.
 */
export function getSmsProviderMode(): SmsProviderMode {
  const raw = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (raw === "twilio") return "twilio";
  return "mock";
}

export function getSmsProvider(): SmsProvider {
  if (getSmsProviderMode() === "twilio") {
    return new TwilioSmsProvider();
  }
  return new MockSmsProvider();
}
