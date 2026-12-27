import { randomBytes } from "node:crypto";
import { maskPhoneE164 } from "@/lib/whatsapp/phone";
import type { SmsProvider, SmsSendResult } from "./provider";

export class MockSmsProvider implements SmsProvider {
  readonly name = "mock" as const;

  async send(
    toE164: string,
    body: string,
    _statusCallback?: string
  ): Promise<SmsSendResult> {
    const id = `SMMOCK${randomBytes(8).toString("hex")}`;
    console.info("[schemio/sms/mock]", {
      id,
      to: maskPhoneE164(toE164),
      chars: body.length,
    });
    return {
      id,
      status: "simulated",
    };
  }
}
