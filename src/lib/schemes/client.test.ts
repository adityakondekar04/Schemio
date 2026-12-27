import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearSchemeCache,
  fetchActiveSchemes,
  getLocalizedSchemeName,
  mapApiSchemeToRuleDocument,
  mapApplicationMode,
  type ApiSchemeSummary,
} from "./client";

const SAMPLE_SUMMARY: ApiSchemeSummary = {
  id: "scheme-1",
  slug: "pm-kisan",
  name: "PM-KISAN Samman Nidhi",
  localizedNames: {
    hi: "पीएम-किसान सम्मान निधि",
    mr: "पीएम-किसान सन्मान निधी",
  },
  department: "Ministry of Agriculture",
  level: "central",
  state: null,
  version: 1,
  isActive: true,
  lastVerifiedDate: "2026-01-15",
  benefitSummary: "₹6,000/year direct transfer",
  applicationMode: "online_only",
  officialPortalUrl: "https://pmkisan.gov.in",
  deadline: { type: "rolling", label: "Open year-round" },
  tags: ["farmers", "central"],
  isDemo: false,
  requiredDocuments: ["aadhaar"],
  alternativeSchemeSlugs: [],
  predicateCount: 1,
  unverifiedCitationCount: 0,
  rules: {
    id: "r1",
    fact: "owns_agricultural_land",
    op: "is_true",
    kind: "eligibility",
    citation: {
      clauseId: "Sec-1",
      summary: "Must own cultivable land",
      sourceTitle: "PM-KISAN Guidelines",
      sourceUrl: "https://pmkisan.gov.in",
      verifiedDate: "2026-01-15",
    },
  },
};

afterEach(() => {
  clearSchemeCache();
  vi.unstubAllGlobals();
});

describe("schemes client loader", () => {
  it("maps ApiSchemeSummary into SchemeRuleDocument preserving optional fields", () => {
    const doc = mapApiSchemeToRuleDocument(SAMPLE_SUMMARY);
    expect(doc.slug).toBe("pm-kisan");
    expect(doc.state).toBeUndefined();
    expect(doc.metadata).toBeUndefined();
    expect(doc.deadline?.type).toBe("rolling");
    expect(doc.rules).toEqual(SAMPLE_SUMMARY.rules);

    const demoDoc = mapApiSchemeToRuleDocument({
      ...SAMPLE_SUMMARY,
      state: "Maharashtra",
      level: "state",
      isDemo: true,
    });
    expect(demoDoc.state).toBe("Maharashtra");
    expect(demoDoc.metadata).toEqual({ isDemo: true });
  });

  it("maps application modes and localized names", () => {
    expect(mapApplicationMode("online_only")).toBe("Online");
    expect(mapApplicationMode("hybrid")).toBe("Hybrid");
    expect(mapApplicationMode("in_person_required")).toBe("1 Visit");

    expect(getLocalizedSchemeName(SAMPLE_SUMMARY, "en")).toBe(
      "PM-KISAN Samman Nidhi"
    );
    expect(getLocalizedSchemeName(SAMPLE_SUMMARY, "hi")).toBe(
      "पीएम-किसान सम्मान निधि"
    );
    expect(getLocalizedSchemeName(SAMPLE_SUMMARY, "mr")).toBe(
      "पीएम-किसान सन्मान निधी"
    );
  });

  it("caches responses and coalesces concurrent in-flight requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ ok: true, data: { schemes: [SAMPLE_SUMMARY] } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([
      fetchActiveSchemes(),
      fetchActiveSchemes(),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(1);
    expect(b).toEqual(a);

    const c = await fetchActiveSchemes();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(c[0].slug).toBe("pm-kisan");
  });

  it("surfaces API errors and never poisons the cache", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: "DB_DOWN", message: "Service unavailable" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, data: { schemes: [SAMPLE_SUMMARY] } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchActiveSchemes()).rejects.toThrow("Service unavailable");
    const recovered = await fetchActiveSchemes();
    expect(recovered).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
