/**
 * Bounded sliding-window log rate limiter (per-instance in-memory).
 *
 * For multi-region/serverless production scale, replace the backing Map with
 * Redis / Upstash sorted sets using the exact same sliding-window algorithm.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

const DEFAULT_MAX_KEYS = 5_000;

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxKeys: number;

  constructor(maxKeys: number = DEFAULT_MAX_KEYS) {
    this.maxKeys = Math.max(100, maxKeys);
  }

  check(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number = Date.now()
  ): RateLimitResult {
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key);

    // Prune timestamps outside the sliding window; re-insert to refresh LRU order
    const active = existing ? existing.filter((ts) => ts > cutoff) : [];
    if (existing) {
      this.buckets.delete(key);
    }

    if (active.length >= maxRequests) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? nowMs;
      const resetAtMs = oldest + windowMs;
      return {
        allowed: false,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);
    this.evictIfNeeded(nowMs, windowMs);

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - active.length),
      resetAtMs: (active[0] ?? nowMs) + windowMs,
      retryAfterSeconds: 0,
    };
  }

  reset(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }

  get size(): number {
    return this.buckets.size;
  }

  private evictIfNeeded(nowMs: number, windowMs: number): void {
    if (this.buckets.size <= this.maxKeys) return;

    // First drop completely stale buckets
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of this.buckets) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1]! <= cutoff) {
        this.buckets.delete(k);
      }
      if (this.buckets.size <= this.maxKeys) return;
    }

    // Fall back to evicting oldest LRU entries
    while (this.buckets.size > this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }
}

const globalForRateLimit = globalThis as unknown as {
  schemioRateLimiter: SlidingWindowRateLimiter | undefined;
};

const sharedLimiter =
  globalForRateLimit.schemioRateLimiter ?? new SlidingWindowRateLimiter();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.schemioRateLimiter = sharedLimiter;
}

export function limit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs?: number
): RateLimitResult {
  return sharedLimiter.check(key, maxRequests, windowMs, nowMs);
}
