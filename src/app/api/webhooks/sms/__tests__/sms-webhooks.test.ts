import twilio from "twilio";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  alertSubscription: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  whatsappNotification: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { POST as inboundSms } from "../route";
import { POST as smsStatus } from "../status/route";

const TEST_TOKEN = "test-twilio-auth-token-0123456789";

function signFormRequest(url: string, params: Record<string, string>): Request {
  const sig = twilio.getExpectedTwilioSignature(TEST_TOKEN, url, params);
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "x-twilio-signature": sig,
    },
    body: new URLSearchParams(params).toString(),
  });
}

describe("SMS webhooks (inbound STOP + monotonic status)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TWILIO_AUTH_TOKEN = TEST_TOKEN;
    process.env.NEXT_PUBLIC_APP_URL = "https://schemio.example";
  });

  it("rejects unsigned requests with 403", async () => {
    const req = new Request("https://schemio.example/api/webhooks/sms", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "From=%2B919876543210&Body=STOP",
    });
    const res = await inboundSms(req);
    expect(res.status).toBe(403);
  });

  it("disables smsEnabled and deactivates SMS-only subscription on STOP", async () => {
    mockPrisma.alertSubscription.findUnique.mockResolvedValueOnce({
      id: "sub-1",
      preferredLanguage: "en",
      whatsappEnabled: false,
      smsEnabled: true,
      isActive: true,
    });
    mockPrisma.alertSubscription.update.mockResolvedValueOnce({});

    const req = signFormRequest("https://schemio.example/api/webhooks/sms", {
      From: "+919876543210",
      Body: "STOP",
    });

    const res = await inboundSms(req);
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<Response><Message>");
    expect(mockPrisma.alertSubscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "sub-1" },
        data: expect.objectContaining({
          smsEnabled: false,
          isActive: false,
        }),
      })
    );
  });

  it("updates SMS delivery status monotonically via /api/webhooks/sms/status", async () => {
    mockPrisma.whatsappNotification.findFirst.mockResolvedValueOnce({
      id: "notif-1",
      status: "sent",
      sentAt: new Date("2026-12-27T12:00:00.000Z"),
    });
    mockPrisma.whatsappNotification.update.mockResolvedValueOnce({});

    const req = signFormRequest(
      "https://schemio.example/api/webhooks/sms/status",
      {
        MessageSid: "SM1234567890",
        MessageStatus: "delivered",
      }
    );

    const res = await smsStatus(req);
    expect(res.status).toBe(200);
    expect(mockPrisma.whatsappNotification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "notif-1" },
        data: expect.objectContaining({ status: "delivered" }),
      })
    );
  });
});
