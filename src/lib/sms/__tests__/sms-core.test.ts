import { describe, expect, it, vi } from "vitest";
import rawScheme from "@/data/schemes/demo-mh-pwd-skill-grant.json";
import { MockSmsProvider } from "@/lib/sms/mock";
import { getSmsProviderMode } from "@/lib/sms/provider";
import {
  formatSmsAlert,
  formatSmsHelpReply,
  formatSmsOptOutConfirmation,
  formatSmsWelcome,
} from "@/lib/sms/templates";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import { matchAndNotify } from "@/lib/whatsapp/matcher";
import { MockWhatsAppProvider } from "@/lib/whatsapp/mock";

describe("SMS provider & compact EN/HI/MR templates", () => {
  it("defaults SMS provider mode to mock when unset", () => {
    const prev = process.env.SMS_PROVIDER;
    delete process.env.SMS_PROVIDER;
    expect(getSmsProviderMode()).toBe("mock");
    process.env.SMS_PROVIDER = "twilio";
    expect(getSmsProviderMode()).toBe("twilio");
    if (prev === undefined) delete process.env.SMS_PROVIDER;
    else process.env.SMS_PROVIDER = prev;
  });

  it("formats compact EN/HI/MR SMS alerts with DEMO tag, plan URL, and STOP opt-out", () => {
    const en = formatSmsAlert({
      lang: "en",
      schemeName: "Divyang Skill Grant",
      benefitSummary: "₹10,000 digital skill stipend",
      planUrl: "https://schemio.in/plan/abc123",
      isDemo: true,
    });
    expect(en).toContain("[DEMO]");
    expect(en).toContain("https://schemio.in/plan/abc123");
    expect(en).toContain("STOP");
    expect(en.length).toBeLessThan(200);

    const hi = formatSmsAlert({
      lang: "hi",
      schemeName: "दिव्यांग कौशल अनुदान",
      benefitSummary: "₹10,000 अनुदान",
      planUrl: "https://schemio.in/plan/abc123",
      isDemo: false,
    });
    expect(hi).not.toContain("[DEMO]");
    expect(hi).toContain("STOP");

    expect(formatSmsWelcome("mr")).toContain("SMS");
    expect(formatSmsOptOutConfirmation("en")).toContain("paused");
    expect(formatSmsHelpReply("hi")).toContain("STOP");
  });

  it("dispatches SMS-only subscriptions through SmsProvider with per-channel claim", async () => {
    const smsSend = vi.fn().mockResolvedValue({ id: "SMSID123", status: "sent" });
    const waSend = vi.fn().mockResolvedValue({ id: "WASID999", status: "sent" });
    const claimedChannels: string[] = [];

    const result = await matchAndNotify(
      {
        id: "scheme-1",
        slug: "demo-mh-pwd-skill-grant",
        version: 1,
        doc: rawScheme as unknown as SchemeRuleDocument,
      },
      {
        provider: { ...new MockWhatsAppProvider(), name: "mock", send: waSend },
        smsProvider: { ...new MockSmsProvider(), name: "twilio", send: smsSend },
        appOrigin: "https://schemio.in",
        now: new Date("2026-12-27T12:00:00.000Z"),
        fetchPendingSubscriptions: async () => [
          {
            id: "sub-sms-only",
            phoneE164: "+919876543210",
            preferredLanguage: "en",
            caregiverMode: false,
            whatsappEnabled: false,
            smsEnabled: true,
            verifiedFactsJson: {
              state: "Maharashtra",
              age: 24,
              has_disability: true,
              disability_percentage: 50,
            },
          },
        ],
        claimRow: async (input) => {
          claimedChannels.push(input.channel);
          return `notif-${input.channel}`;
        },
        persistPlanSnapshot: vi.fn().mockResolvedValue(undefined),
        finalizeNotification: vi.fn().mockResolvedValue(undefined),
      }
    );

    expect(result.eligibleMatched).toBe(1);
    expect(result.sentCount).toBe(1);
    expect(claimedChannels).toEqual(["sms"]);
    expect(smsSend).toHaveBeenCalledTimes(1);
    expect(waSend).not.toHaveBeenCalled();
    expect(result.notificationsSent[0]?.channel).toBe("sms");
    expect(result.notificationsSent[0]?.status).toBe("sent");
  });
});
