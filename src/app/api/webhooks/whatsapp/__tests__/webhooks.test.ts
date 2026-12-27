import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canTransitionDeliveryStatus } from "@/lib/whatsapp/status";

const {
  mockSubFindUnique,
  mockSubUpdate,
  mockNotifFindFirst,
  mockNotifUpdate,
} = vi.hoisted(() => ({
  mockSubFindUnique: vi.fn(),
  mockSubUpdate: vi.fn(),
  mockNotifFindFirst: vi.fn(),
  mockNotifUpdate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    alertSubscription: {
      findUnique: mockSubFindUnique,
      update: mockSubUpdate,
    },
    whatsappNotification: {
      findFirst: mockNotifFindFirst,
      update: mockNotifUpdate,
    },
  },
}));

function sign(authToken: string, url: string, params: Record<string, string>) {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => `${k}${params[k]}`)
      .join("");
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

describe("Twilio WhatsApp webhooks", () => {
  beforeEach(() => {
    process.env.WHATSAPP_PROVIDER = "twilio";
    process.env.TWILIO_AUTH_TOKEN = "webhook-secret-token";
    process.env.NEXT_PUBLIC_APP_URL = "https://schemio.trycloudflare.com";
    vi.clearAllMocks();
  });

  it("enforces monotonic delivery status transitions (prevents read -> sent regression)", () => {
    expect(canTransitionDeliveryStatus("queued", "sent")).toBe(true);
    expect(canTransitionDeliveryStatus("sent", "delivered")).toBe(true);
    expect(canTransitionDeliveryStatus("delivered", "read")).toBe(true);
    expect(canTransitionDeliveryStatus("read", "sent")).toBe(false);
    expect(canTransitionDeliveryStatus("read", "delivered")).toBe(false);
    expect(canTransitionDeliveryStatus("read", "failed")).toBe(false);
    expect(canTransitionDeliveryStatus("sent", "failed")).toBe(true);
  });

  it("rejects inbound webhook with invalid or missing X-Twilio-Signature (403)", async () => {
    const { POST } = await import("../route");
    const req = new Request("http://localhost:3000/api/webhooks/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ From: "whatsapp:+919876543210", Body: "STOP" }).toString(),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockSubUpdate).not.toHaveBeenCalled();
  });

  it("handles STOP in EN, HI, and MR with valid Twilio signature and TwiML response", async () => {
    const { POST } = await import("../route");
    const canonicalUrl = "https://schemio.trycloudflare.com/api/webhooks/whatsapp";

    for (const [lang, bodyText] of [
      ["en", "STOP"],
      ["hi", "बंद"],
      ["mr", "थांबवा"],
    ] as const) {
      mockSubFindUnique.mockResolvedValueOnce({
        id: `sub-${lang}`,
        preferredLanguage: lang,
        isActive: true,
      });
      mockSubUpdate.mockResolvedValueOnce({});

      const params = { From: "whatsapp:+919876543210", Body: bodyText };
      const req = new Request("http://localhost:3000/api/webhooks/whatsapp", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-twilio-signature": sign("webhook-secret-token", canonicalUrl, params),
        },
        body: new URLSearchParams(params).toString(),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/xml");
      const xml = await res.text();
      expect(xml).toContain("<Response><Message>");
    }

    expect(mockSubUpdate).toHaveBeenCalledTimes(3);
  });

  it("updates notification delivery status monotonically and ignores unknown SIDs", async () => {
    const { POST } = await import("../status/route");
    const canonicalUrl =
      "https://schemio.trycloudflare.com/api/webhooks/whatsapp/status";

    // Out-of-order callback: read -> sent must NOT update
    mockNotifFindFirst.mockResolvedValueOnce({ id: "n-1", status: "read" });
    const staleParams = { MessageSid: "SM111", MessageStatus: "sent" };
    const staleRes = await POST(
      new Request("http://localhost:3000/api/webhooks/whatsapp/status", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-twilio-signature": sign(
            "webhook-secret-token",
            canonicalUrl,
            staleParams
          ),
        },
        body: new URLSearchParams(staleParams).toString(),
      })
    );
    expect(staleRes.status).toBe(200);
    expect(mockNotifUpdate).not.toHaveBeenCalled();

    // Forward callback: sent -> delivered MUST update
    mockNotifFindFirst.mockResolvedValueOnce({ id: "n-2", status: "sent" });
    mockNotifUpdate.mockResolvedValueOnce({});
    const fwdParams = { MessageSid: "SM222", MessageStatus: "delivered" };
    const fwdRes = await POST(
      new Request("http://localhost:3000/api/webhooks/whatsapp/status", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-twilio-signature": sign(
            "webhook-secret-token",
            canonicalUrl,
            fwdParams
          ),
        },
        body: new URLSearchParams(fwdParams).toString(),
      })
    );
    expect(fwdRes.status).toBe(200);
    expect(mockNotifUpdate).toHaveBeenCalledWith({
      where: { id: "n-2" },
      data: { status: "delivered" },
    });

    // Unknown SID -> 200 no-op
    mockNotifFindFirst.mockResolvedValueOnce(null);
    const unkParams = { MessageSid: "SM999", MessageStatus: "delivered" };
    const unkRes = await POST(
      new Request("http://localhost:3000/api/webhooks/whatsapp/status", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-twilio-signature": sign(
            "webhook-secret-token",
            canonicalUrl,
            unkParams
          ),
        },
        body: new URLSearchParams(unkParams).toString(),
      })
    );
    expect(unkRes.status).toBe(200);
    expect(mockNotifUpdate).toHaveBeenCalledTimes(1);
  });
});
