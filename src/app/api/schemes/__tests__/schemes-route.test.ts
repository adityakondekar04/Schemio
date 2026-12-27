import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSchemeFixtures } from "@/lib/__tests__/fixtures";
import { SchemeRuleDocumentSchema } from "@/lib/types/rules";

const mockGetActiveSchemes = vi.fn();
const mockGetSchemeBySlug = vi.fn();

vi.mock("@/lib/schemes/repository", () => ({
  getActiveSchemes: (...args: unknown[]) => mockGetActiveSchemes(...args),
  getSchemeBySlug: (...args: unknown[]) => mockGetSchemeBySlug(...args),
}));

describe("GET /api/schemes — demo gating, timing-safe admin auth, and caching", () => {
  const allRecords = loadSchemeFixtures().map((doc) => ({
    id: `id-${doc.slug}`,
    slug: doc.slug,
    version: doc.version,
    isActive: !doc.tags.includes("demo-unpublished"),
    publishedAt: "2026-12-27T00:00:00.000Z",
    lastVerifiedDate: doc.lastVerifiedDate,
    doc,
  }));

  const originalSecret = process.env.ADMIN_TRIGGER_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_TRIGGER_SECRET = "super-secret-admin-key-for-tests";
    mockGetActiveSchemes.mockImplementation(
      async (opts?: { includeDemo?: boolean }) =>
        opts?.includeDemo
          ? allRecords
          : allRecords.filter((r) => r.isActive && r.doc.metadata?.isDemo !== true)
    );
    mockGetSchemeBySlug.mockImplementation(async (slug: string) =>
      allRecords.find((r) => r.slug === slug) ?? null
    );
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.ADMIN_TRIGGER_SECRET;
    } else {
      process.env.ADMIN_TRIGGER_SECRET = originalSecret;
    }
  });

  it("returns 9 active non-demo schemes with public s-maxage Cache-Control and valid rule documents", async () => {
    const { GET } = await import("../route");
    const res = await GET(new Request("http://localhost:3000/api/schemes"));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=300"
    );

    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.count).toBe(9);
    expect(
      body.data.schemes.some((s: { isDemo: boolean }) => s.isDemo)
    ).toBe(false);

    // Every returned scheme payload validates cleanly against SchemeRuleDocumentSchema
    for (const s of body.data.schemes) {
      const parsed = SchemeRuleDocumentSchema.safeParse({
        ...s,
        state: s.state ?? undefined,
        deadline: s.deadline ?? undefined,
      });
      expect(parsed.success, `Schema check failed for ${s.slug}`).toBe(true);
    }
  });

  it("rejects ?includeDemo=1 without or with wrong x-admin-secret (403)", async () => {
    const { GET } = await import("../route");

    const missing = await GET(
      new Request("http://localhost:3000/api/schemes?includeDemo=1")
    );
    expect(missing.status).toBe(403);

    const wrong = await GET(
      new Request("http://localhost:3000/api/schemes?includeDemo=1", {
        headers: { "x-admin-secret": "wrong-secret" },
      })
    );
    expect(wrong.status).toBe(403);
  });

  it("allows ?includeDemo=1 with valid x-admin-secret and disables public CDN caching", async () => {
    const { GET } = await import("../route");

    const res = await GET(
      new Request("http://localhost:3000/api/schemes?includeDemo=1", {
        headers: { "x-admin-secret": "super-secret-admin-key-for-tests" },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");

    const body = await res.json();
    expect(body.data.count).toBe(10);
    expect(
      body.data.schemes.some(
        (s: { slug: string }) => s.slug === "demo-mh-pwd-skill-grant"
      )
    ).toBe(true);
  });
});
