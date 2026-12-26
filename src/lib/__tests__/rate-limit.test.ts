import { describe, expect, it } from "vitest";
import { SlidingWindowRateLimiter } from "@/lib/rate-limit";

describe("SlidingWindowRateLimiter", () => {
  it("allows requests within quota and blocks overflow with retryAfter", () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 1_000_000;

    expect(limiter.check("ip:1", 3, 60_000, t0).allowed).toBe(true);
    expect(limiter.check("ip:1", 3, 60_000, t0 + 1_000).allowed).toBe(true);
    expect(limiter.check("ip:1", 3, 60_000, t0 + 2_000).allowed).toBe(true);

    const blocked = limiter.check("ip:1", 3, 60_000, t0 + 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(57);
  });

  it("expires oldest events cleanly as the sliding window advances", () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 1_000_000;

    expect(limiter.check("ip:2", 2, 10_000, t0).allowed).toBe(true);
    expect(limiter.check("ip:2", 2, 10_000, t0 + 5_000).allowed).toBe(true);
    expect(limiter.check("ip:2", 2, 10_000, t0 + 6_000).allowed).toBe(false);

    // At t0 + 10_001 the first request has slid out of the 10s window
    const recovered = limiter.check("ip:2", 2, 10_000, t0 + 10_001);
    expect(recovered.allowed).toBe(true);
    expect(recovered.remaining).toBe(0);
  });

  it("bounds total tracked keys via LRU eviction", () => {
    const limiter = new SlidingWindowRateLimiter(100);
    const t0 = 2_000_000;
    for (let i = 0; i < 150; i++) {
      limiter.check(`ip:${i}`, 5, 60_000, t0 + i);
    }
    expect(limiter.size).toBeLessThanOrEqual(100);
  });
});
