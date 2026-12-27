import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockVerifiedPlanFindUnique,
  mockAlertSubUpsert,
  mockSchemeFindFirst,
  mockSchemeUpdate,
  mockNotificationFindMany,
  mockMatchAndNotify,
  mockGetSessionUser,
} = vi.hoisted(() => ({
  mockVerifiedPlanFindUnique: vi.fn(),
  mockAlertSubUpsert: vi.fn(),
  mockSchemeFindFirst: vi.fn(),
  mockSchemeUpdate: vi.fn(),
  mockNotificationFindMany: vi.fn(),
  mockMatchAndNotify: vi.fn(),
  mockGetSessionUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    verifiedPlan: { findUnique: mockVerifiedPlanFindUnique },
    alertSubscription: { upsert: mockAlertSubUpsert },
    scheme: { findFirst: mockSchemeFindFirst, update: mockSchemeUpdate },
    whatsappNotification: { findMany: mockNotificationFindMany },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mockGetSessionUser,
}));

vi.mock("@/lib/whatsapp/matcher", () => ({
  matchAndNotify: mockMatchAndNotify,
}));

vi.mock("@/lib/schemes/repository", () => ({
  rowToSchemeDoc: vi.fn((r) => ({ slug: r.slug, version: r.version, metadata: { isDemo: true }, tags: ["demo"] })),
}));

const VALID_TOKEN = "AbCdEfGhIjKlMnOpQrStUv";

describe("Alert API routes", () => {
  beforeEach(() => {
    process.env.WHATSAPP_PROVIDER = "mock";
    process.env.ADMIN_TRIGGER_SECRET = "super-secret-admin-key-123";
    process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+14155238886";
    process.env.TWILIO_SANDBOX_JOIN_CODE = "join sage-leaf";
    vi.clearAllMocks();
  });

  it("POST /api/alerts/subscribe requires literal consent:true and valid phone", async () => {
    const { POST } = await import("../subscribe/route");

    const noConsentRes = await POST(
      new Request("http://localhost:3000/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.0.1" },
        body: JSON.stringify({
          planToken: VALID_TOKEN,
          phone: "9876543210",
          language: "en",
          consent: false,
        }),
      })
    );
    expect(noConsentRes.status).toBe(400);

    const badPhoneRes = await POST(
      new Request("http://localhost:3000/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.0.2" },
        body: JSON.stringify({
          planToken: VALID_TOKEN,
          phone: "12345",
          language: "en",
          consent: true,
        }),
      })
    );
    expect(badPhoneRes.status).toBe(422);
    expect((await badPhoneRes.json()).error.code).toBe("INVALID_PHONE");
  });

  it("POST /api/alerts/subscribe saves verified plan facts and returns simulated welcome + join URL", async () => {
    mockVerifiedPlanFindUnique.mockResolvedValue({
      id: "plan-1",
      userId: null,
      approvedFactsJson: {
        facts: { state: "Maharashtra", has_disability: true, disability_percentage: 60, age: 25 },
        language: "mr",
        caregiverMode: false,
      },
    });
    mockAlertSubUpsert.mockResolvedValue({
      id: "sub-1",
      preferredLanguage: "mr",
      isActive: true,
    });

    const { POST } = await import("../subscribe/route");
    const res = await POST(
      new Request("http://localhost:3000/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.0.3" },
        body: JSON.stringify({
          planToken: VALID_TOKEN,
          phone: "98765 43210",
          language: "mr",
          consent: true,
        }),
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.data.welcomeMessageStatus).toBe("simulated");
    expect(json.data.maskedPhone).toBe("+91••••••3210");
    expect(json.data.sandboxJoinUrl).toBe(
      "https://wa.me/14155238886?text=join%20sage-leaf"
    );
  });

  it("POST /api/alerts/trigger rejects bad/missing admin secret with 401 and publishes inactive demo scheme", async () => {
    const { POST } = await import("../trigger/route");

    const badRes = await POST(
      new Request("http://localhost:3000/api/alerts/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-secret": "wrong" },
        body: JSON.stringify({ schemeSlug: "demo-mh-pwd-skill-grant" }),
      })
    );
    expect(badRes.status).toBe(401);

    mockSchemeFindFirst.mockResolvedValue({
      id: "scheme-demo",
      slug: "demo-mh-pwd-skill-grant",
      version: 1,
      isActive: false,
    });
    mockSchemeUpdate.mockResolvedValue({});
    mockMatchAndNotify.mockResolvedValue({
      schemeSlug: "demo-mh-pwd-skill-grant",
      schemeVersion: 1,
      isDemo: true,
      dryRun: false,
      subscribersEvaluated: 1,
      eligibleMatched: 1,
      sentCount: 1,
      failedCount: 0,
      skippedDuplicateCount: 0,
      notificationsSent: [],
    });

    const okRes = await POST(
      new Request("http://localhost:3000/api/alerts/trigger", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": "super-secret-admin-key-123",
        },
        body: JSON.stringify({ schemeSlug: "demo-mh-pwd-skill-grant" }),
      })
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.data.schemePublished).toBe(true);
    expect(mockSchemeUpdate).toHaveBeenCalledTimes(1);
    expect(mockMatchAndNotify).toHaveBeenCalledTimes(1);
  });

  it("GET /api/alerts/logs masks phone numbers and enforces admin or user auth", async () => {
    mockGetSessionUser.mockResolvedValue(null);
    const { GET } = await import("../logs/route");

    const unauthRes = await GET(new Request("http://localhost:3000/api/alerts/logs"));
    expect(unauthRes.status).toBe(401);

    mockNotificationFindMany.mockResolvedValue([
      {
        id: "n-1",
        schemeVersion: 1,
        status: "simulated",
        provider: "mock",
        providerMessageId: "MOCK-AAAA",
        checklistToken: VALID_TOKEN,
        errorMessage: null,
        createdAt: new Date("2026-12-27T09:00:00Z"),
        sentAt: new Date("2026-12-27T09:00:01Z"),
        subscription: {
          phoneE164: "+919876543210",
          preferredLanguage: "en",
          isActive: true,
        },
        scheme: {
          slug: "demo-mh-pwd-skill-grant",
          name: "Demo Scheme",
        },
      },
    ]);

    const adminRes = await GET(
      new Request("http://localhost:3000/api/alerts/logs?limit=10", {
        headers: { "x-admin-secret": "super-secret-admin-key-123" },
      })
    );
    expect(adminRes.status).toBe(200);
    const json = await adminRes.json();
    expect(json.data.notifications[0].maskedPhone).toBe("+91••••••3210");
    expect(JSON.stringify(json)).not.toContain("9876543210");
  });
});
