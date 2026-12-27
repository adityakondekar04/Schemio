import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeFactsDigest } from "@/lib/plan/service";

const mockSessionUser = vi.hoisted(() => ({ value: null as { id: string; email: string; name: string } | null }));
const mockTx = vi.hoisted(() => ({
  $executeRaw: vi.fn().mockResolvedValue(1),
  session: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  verifiedPlan: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
}));
const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
  verifiedPlan: {
    findUnique: vi.fn(),
  },
  scheme: {
    findFirst: vi.fn(),
  },
  $queryRaw: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(async () => mockSessionUser.value),
}));

import { GET as getPlan } from "../[token]/route";
import { POST as approvePlan } from "../approve/route";

const SESSION_UUID = "11111111-1111-4111-8111-111111111111";

describe("POST /api/plan/approve & GET /api/plan/[token]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSessionUser.value = null;
  });

  it("rejects approval when confirmed checkbox is not literally true", async () => {
    const req = new Request("http://localhost:3000/api/plan/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({
        sessionId: SESSION_UUID,
        approvedFacts: { age: 52, state: "Maharashtra" },
        confirmed: false,
      }),
    });

    const res = await approvePlan(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(mockTx.verifiedPlan.create).not.toHaveBeenCalled();
  });

  it("enforces session ownership when session belongs to a signed-in user", async () => {
    mockTx.session.findUnique.mockResolvedValueOnce({
      id: SESSION_UUID,
      userId: "owner-user-id",
      language: "en",
      caregiverMode: false,
      factsJson: {},
      provenanceJson: {},
      messagesJson: [],
      evaluationSnapshotJson: {},
      status: "active",
    });
    mockSessionUser.value = {
      id: "other-user-id",
      email: "other@example.com",
      name: "Other",
    };

    const req = new Request("http://localhost:3000/api/plan/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.2" },
      body: JSON.stringify({
        sessionId: SESSION_UUID,
        approvedFacts: { age: 52, state: "Maharashtra" },
        confirmed: true,
      }),
    });

    const res = await approvePlan(req);
    expect(res.status).toBe(403);
    expect(mockTx.verifiedPlan.create).not.toHaveBeenCalled();
  });

  it("replays the existing token idempotently when approved facts match", async () => {
    const facts = {
      age: 52,
      state: "Maharashtra",
      has_disability: true,
      disability_percentage: 80,
    };
    const existingToken = "AbCdEfGhIjKlMnOpQrStUv";

    mockTx.session.findUnique.mockResolvedValueOnce({
      id: SESSION_UUID,
      userId: null,
      language: "en",
      caregiverMode: false,
      factsJson: facts,
      provenanceJson: {},
      messagesJson: [],
      evaluationSnapshotJson: {},
      status: "approved",
    });
    mockTx.verifiedPlan.findFirst.mockResolvedValueOnce({
      id: "plan-1",
      checklistToken: existingToken,
      approvedFactsJson: {
        facts,
        provenance: {},
        digest: computeFactsDigest(facts),
        language: "en",
        caregiverMode: false,
      },
      approvedAt: new Date("2026-12-27T06:30:00.000Z"),
    });

    const req = new Request("http://localhost:3000/api/plan/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.3" },
      body: JSON.stringify({
        sessionId: SESSION_UUID,
        // Intentionally reversed key order to verify canonical digest matching
        approvedFacts: {
          disability_percentage: 80,
          has_disability: true,
          state: "Maharashtra",
          age: 52,
        },
        confirmed: true,
      }),
    });

    const res = await approvePlan(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.checklistToken).toBe(existingToken);
    expect(body.data.idempotentReplay).toBe(true);
    expect(mockTx.verifiedPlan.create).not.toHaveBeenCalled();
  });

  it("creates an immutable verified_plan and marks session approved on fresh approval", async () => {
    mockTx.session.findUnique.mockResolvedValueOnce({
      id: SESSION_UUID,
      userId: null,
      language: "en",
      caregiverMode: false,
      factsJson: {},
      provenanceJson: {},
      messagesJson: [],
      evaluationSnapshotJson: {},
      status: "active",
    });
    mockTx.verifiedPlan.findFirst.mockResolvedValueOnce(null);
    mockTx.verifiedPlan.create.mockResolvedValueOnce({
      id: "plan-new",
      approvedAt: new Date("2026-12-27T06:35:00.000Z"),
    });
    mockTx.session.update.mockResolvedValueOnce({});

    const req = new Request("http://localhost:3000/api/plan/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.4" },
      body: JSON.stringify({
        sessionId: SESSION_UUID,
        approvedFacts: {
          age: 52,
          state: "Maharashtra",
          has_disability: true,
          disability_percentage: 80,
          is_bpl: true,
        },
        confirmed: true,
      }),
    });

    const res = await approvePlan(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.planId).toBe("plan-new");
    expect(body.data.checklistToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(body.data.planUrl).toContain(`/plan/${body.data.checklistToken}`);
    expect(body.data.idempotentReplay).toBe(false);
    expect(mockTx.session.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: SESSION_UUID },
        data: expect.objectContaining({ status: "approved" }),
      })
    );
  });

  it("returns identical 404 body and private no-store headers for malformed and unknown tokens", async () => {
    mockPrisma.verifiedPlan.findUnique.mockResolvedValueOnce(null);

    const malformedRes = await getPlan(
      new Request("http://localhost:3000/api/plan/bad!"),
      { params: Promise.resolve({ token: "bad!" }) }
    );
    const unknownRes = await getPlan(
      new Request("http://localhost:3000/api/plan/AbCdEfGhIjKlMnOpQrStUv"),
      { params: Promise.resolve({ token: "AbCdEfGhIjKlMnOpQrStUv" }) }
    );

    expect(malformedRes.status).toBe(404);
    expect(unknownRes.status).toBe(404);
    expect(await malformedRes.json()).toEqual(await unknownRes.json());
    expect(malformedRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(unknownRes.headers.get("X-Robots-Tag")).toBe("noindex");
  });
});
