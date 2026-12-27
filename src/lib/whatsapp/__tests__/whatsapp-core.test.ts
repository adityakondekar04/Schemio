import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MockWhatsAppProvider } from "../mock";
import { maskPhoneE164, normalizeE164, stripWhatsAppPrefix } from "../phone";
import {
  buildTwimlMessage,
  formatAlert,
  formatWelcome,
  isStopCommand,
  MAX_WHATSAPP_CHARS,
} from "../templates";
import {
  buildSandboxJoinUrl,
  resolveCanonicalWebhookUrl,
  validateTwilioSignature,
} from "../twilio";

function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>
): string {
  const sortedKeys = Object.keys(params).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + params[key];
  }
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

describe("WhatsApp phone utilities", () => {
  it("normalizes Indian mobile and E.164 formats cleanly", () => {
    expect(normalizeE164("+91 98765-43210")).toBe("+919876543210");
    expect(normalizeE164("919876543210")).toBe("+919876543210");
    expect(normalizeE164("09876543210")).toBe("+919876543210");
    expect(normalizeE164("9876543210")).toBe("+919876543210");
    expect(stripWhatsAppPrefix("whatsapp:+919876543210")).toBe("+919876543210");
    expect(normalizeE164("+14155238886")).toBe("+14155238886");
  });

  it("rejects invalid phone numbers", () => {
    expect(normalizeE164("12345")).toBeNull();
    expect(normalizeE164("5876543210")).toBeNull(); // Indian mobile starts 6-9
    expect(normalizeE164("not-a-phone")).toBeNull();
    expect(normalizeE164("")).toBeNull();
  });

  it("masks phone numbers for logs and UI", () => {
    expect(maskPhoneE164("+919876543210")).toBe("+91••••••3210");
    expect(maskPhoneE164("whatsapp:+919876543210")).toBe("+91••••••3210");
    expect(maskPhoneE164("12")).toBe("••••");
  });
});

describe("WhatsApp templates & STOP detection", () => {
  it("formats localized EN/HI/MR alerts with DEMO prefix, citations, and <= 1000 chars", () => {
    for (const lang of ["en", "hi", "mr"] as const) {
      const msg = formatAlert({
        lang,
        schemeName: "Maharashtra Divyang Digital Skill Grant",
        benefitSummary: "₹10,000 stipend",
        proofRules: ["Maharashtra resident", "Disability >= 40%"],
        mode: "online_only",
        stepZero: "UDID Card",
        planUrl: "https://schemio.example/plan/token123",
        isDemo: true,
        verifiedDate: "2026-12-27",
      });

      expect(msg.startsWith("[DEMO] ")).toBe(true);
      expect(msg.length).toBeLessThanOrEqual(MAX_WHATSAPP_CHARS);
      expect(msg).toContain("https://schemio.example/plan/token123");
      expect(msg).toContain("STOP");
      expect(msg).not.toContain("**");
    }

    expect(formatWelcome("en")).toContain("STOP");
    expect(formatWelcome("hi")).toContain("बंद");
    expect(formatWelcome("mr")).toContain("थांबवा");
  });

  it("detects multilingual STOP opt-out keywords", () => {
    expect(isStopCommand("STOP")).toBe(true);
    expect(isStopCommand("  stop  ")).toBe(true);
    expect(isStopCommand("UNSUBSCRIBE")).toBe(true);
    expect(isStopCommand("cancel")).toBe(true);
    expect(isStopCommand("बंद")).toBe(true);
    expect(isStopCommand("थांबवा")).toBe(true);
    expect(isStopCommand("hello")).toBe(false);
    expect(isStopCommand("")).toBe(false);
  });

  it("escapes XML safely inside TwiML responses", () => {
    const xml = buildTwimlMessage("Use <STOP> & 'pause'");
    expect(xml).toBe(
      `<?xml version="1.0" encoding="UTF-8"?><Response><Message>Use &lt;STOP&gt; &amp; &apos;pause&apos;</Message></Response>`
    );
  });
});

describe("WhatsApp providers & Twilio signature validation", () => {
  it("MockWhatsAppProvider returns simulated MOCK- ID without network", async () => {
    const provider = new MockWhatsAppProvider();
    const res = await provider.send("+919876543210", "hello");
    expect(res.id).toMatch(/^MOCK-[0-9A-F]{16}$/);
    expect(res.status).toBe("simulated");
  });

  it("builds sandbox join URL from TWILIO_WHATSAPP_FROM and join code", () => {
    const prevFrom = process.env.TWILIO_WHATSAPP_FROM;
    const prevCode = process.env.TWILIO_SANDBOX_JOIN_CODE;
    process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+14155238886";
    process.env.TWILIO_SANDBOX_JOIN_CODE = "join calm-leaf";
    try {
      expect(buildSandboxJoinUrl()).toBe(
        "https://wa.me/14155238886?text=join%20calm-leaf"
      );
    } finally {
      process.env.TWILIO_WHATSAPP_FROM = prevFrom;
      process.env.TWILIO_SANDBOX_JOIN_CODE = prevCode;
    }
  });

  it("resolves canonical forwarded webhook URL and verifies Twilio HMAC-SHA1 signature", () => {
    const authToken = "twilio-test-auth-token";
    const params = { From: "whatsapp:+919876543210", Body: "STOP" };
    const canonicalUrl = "https://demo.trycloudflare.com/api/webhooks/whatsapp";
    const validSig = computeTwilioSignature(authToken, canonicalUrl, params);

    const validReq = new Request("http://localhost:3000/api/webhooks/whatsapp", {
      method: "POST",
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "demo.trycloudflare.com",
        "x-twilio-signature": validSig,
      },
    });
    expect(resolveCanonicalWebhookUrl(validReq)).toBe(canonicalUrl);
    expect(validateTwilioSignature(validReq, params, { authTokenOverride: authToken })).toBe(true);

    // Tampered body must fail signature check
    expect(
      validateTwilioSignature(
        validReq,
        { ...params, Body: "START" },
        { authTokenOverride: authToken }
      )
    ).toBe(false);

    // Missing signature must fail
    const noSigReq = new Request(canonicalUrl, { method: "POST" });
    expect(validateTwilioSignature(noSigReq, params, { authTokenOverride: authToken })).toBe(false);
  });
});
