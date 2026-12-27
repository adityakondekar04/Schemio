import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getDocumentDag } from "@/lib/schemes/repository";
import { createSchemeRuleDocumentSchema } from "@/lib/types/rules";
import {
  matchAndNotify,
  runWithConcurrency,
  type ActiveSubscriptionRow,
} from "../matcher";
import type { WhatsAppProvider } from "../provider";

function loadDemoScheme() {
  const docs = getDocumentDag();
  const schema = createSchemeRuleDocumentSchema(new Set(Object.keys(docs)));
  const raw = JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "src/data/schemes/demo-mh-pwd-skill-grant.json"),
      "utf8"
    )
  );
  return {
    id: "00000000-0000-0000-0000-000000000099",
    slug: raw.slug as string,
    version: raw.version as number,
    doc: schema.parse(raw),
  };
}

describe("WhatsApp claim-first batch matcher", () => {
  it("runs bounded-concurrency worker pool and preserves result order", async () => {
    let active = 0;
    let peak = 0;

    const results = await runWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return n * 10;
    });

    expect(results).toEqual([10, 20, 30, 40, 50, 60]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it("only notifies ELIGIBLE subscribers and skips INSUFFICIENT_INFO and INELIGIBLE", async () => {
    const scheme = loadDemoScheme();
    const subs: ActiveSubscriptionRow[] = [
      {
        id: "sub-eligible",
        phoneE164: "+919876543210",
        preferredLanguage: "mr",
        caregiverMode: false,
        verifiedFactsJson: {
          state: "Maharashtra",
          has_disability: true,
          disability_percentage: 60,
          age: 24,
        },
      },
      {
        id: "sub-insufficient",
        phoneE164: "+919876543211",
        preferredLanguage: "en",
        caregiverMode: false,
        // Missing age -> INSUFFICIENT_INFO (must NEVER trigger alert)
        verifiedFactsJson: {
          state: "Maharashtra",
          has_disability: true,
          disability_percentage: 60,
        },
      },
      {
        id: "sub-ineligible",
        phoneE164: "+919876543212",
        preferredLanguage: "hi",
        caregiverMode: false,
        // Outside Maharashtra -> INELIGIBLE
        verifiedFactsJson: {
          state: "Gujarat",
          has_disability: true,
          disability_percentage: 80,
          age: 35,
        },
      },
    ];

    const sentMessages: Array<{ to: string; body: string }> = [];
    const provider: WhatsAppProvider = {
      name: "mock",
      send: vi.fn(async (to, body) => {
        sentMessages.push({ to, body });
        return { id: "MOCK-1234", status: "simulated" };
      }),
    };

    const claimRow = vi.fn().mockResolvedValue("notif-1");
    const persistPlanSnapshot = vi.fn().mockResolvedValue(undefined);
    const finalizeNotification = vi.fn().mockResolvedValue(undefined);

    const result = await matchAndNotify(scheme, {
      provider,
      appOrigin: "https://schemio.example",
      fetchPendingSubscriptions: async () => subs,
      claimRow,
      persistPlanSnapshot,
      finalizeNotification,
    });

    expect(result.subscribersEvaluated).toBe(3);
    expect(result.eligibleMatched).toBe(1);
    expect(result.sentCount).toBe(1);
    expect(result.skippedDuplicateCount).toBe(0);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]!.to).toBe("+919876543210");
    expect(sentMessages[0]!.body).toContain("[DEMO]");
    expect(sentMessages[0]!.body).toContain("https://schemio.example/plan/");
    expect(sentMessages[0]!.body).toContain("थांबवा");
    expect(persistPlanSnapshot).toHaveBeenCalledTimes(1);
    expect(finalizeNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: "notif-1",
        status: "simulated",
        providerMessageId: "MOCK-1234",
      })
    );
  });

  it("prevents duplicate sends when claim-first INSERT returns null", async () => {
    const scheme = loadDemoScheme();
    const provider: WhatsAppProvider = {
      name: "mock",
      send: vi.fn(),
    };
    const persistPlanSnapshot = vi.fn();

    const result = await matchAndNotify(scheme, {
      provider,
      fetchPendingSubscriptions: async () => [
        {
          id: "sub-dup",
          phoneE164: "+919876543210",
          preferredLanguage: "en",
          caregiverMode: false,
          verifiedFactsJson: {
            state: "Maharashtra",
            has_disability: true,
            disability_percentage: 80,
            age: 40,
          },
        },
      ],
      claimRow: async () => null, // Already claimed by concurrent worker
      persistPlanSnapshot,
      finalizeNotification: vi.fn(),
    });

    expect(result.eligibleMatched).toBe(1);
    expect(result.sentCount).toBe(0);
    expect(result.skippedDuplicateCount).toBe(1);
    expect(provider.send).not.toHaveBeenCalled();
    expect(persistPlanSnapshot).not.toHaveBeenCalled();
  });

  it("isolates individual delivery failures so other eligible subscribers still receive alerts", async () => {
    const scheme = loadDemoScheme();
    const provider: WhatsAppProvider = {
      name: "twilio",
      send: vi
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error("boom"), { code: "63015" }))
        .mockResolvedValueOnce({ id: "SM123", status: "queued" }),
    };

    let claimSeq = 0;
    const finalizeNotification = vi.fn().mockResolvedValue(undefined);

    const result = await matchAndNotify(scheme, {
      provider,
      concurrency: 1,
      fetchPendingSubscriptions: async () => [
        {
          id: "sub-1",
          phoneE164: "+919876543210",
          preferredLanguage: "en",
          caregiverMode: false,
          verifiedFactsJson: {
            state: "Maharashtra",
            has_disability: true,
            disability_percentage: 40,
            age: 22,
          },
        },
        {
          id: "sub-2",
          phoneE164: "+919876543219",
          preferredLanguage: "en",
          caregiverMode: false,
          verifiedFactsJson: {
            state: "Maharashtra",
            has_disability: true,
            disability_percentage: 80,
            age: 62,
          },
        },
      ],
      claimRow: async () => `notif-${++claimSeq}`,
      persistPlanSnapshot: async () => {},
      finalizeNotification,
    });

    expect(result.eligibleMatched).toBe(2);
    expect(result.failedCount).toBe(1);
    expect(result.sentCount).toBe(1);
    expect(finalizeNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: "notif-1",
        status: "failed",
        errorMessage: "Provider error (63015)",
      })
    );
    expect(finalizeNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: "notif-2",
        status: "sent",
        providerMessageId: "SM123",
      })
    );
  });
});
