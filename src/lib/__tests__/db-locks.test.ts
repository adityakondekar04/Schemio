import { describe, expect, it } from "vitest";
import { deriveAdvisoryLockKey } from "@/lib/db/locks";

describe("deriveAdvisoryLockKey", () => {
  it("returns deterministic signed 64-bit bigint keys", () => {
    const k1 = deriveAdvisoryLockKey("auth_sessions", "user-123");
    const k2 = deriveAdvisoryLockKey("auth_sessions", "user-123");
    expect(typeof k1).toBe("bigint");
    expect(k1).toBe(k2);
    const minInt64 = -(BigInt(2) ** BigInt(63));
    const maxInt64 = BigInt(2) ** BigInt(63) - BigInt(1);
    expect(k1).toBeGreaterThanOrEqual(minInt64);
    expect(k1).toBeLessThanOrEqual(maxInt64);
  });

  it("isolates keys across namespaces and entity ids", () => {
    const a = deriveAdvisoryLockKey("auth_sessions", "abc");
    const b = deriveAdvisoryLockKey("whatsapp_alerts", "abc");
    const c = deriveAdvisoryLockKey("auth_sessions", "abd");
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});
