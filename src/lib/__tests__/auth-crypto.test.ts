import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  sha256Hex,
  signHmacSha256,
  timingSafeEqualHex,
  timingSafeEqualString,
  verifyHmacSha256,
} from "@/lib/auth/crypto";
import {
  hashPassword,
  validatePasswordBytes,
  verifyPassword,
} from "@/lib/auth/password";
import { sanitizeNextPath } from "@/lib/auth/redirect";

describe("auth crypto helpers", () => {
  it("generates unique URL-safe CSPRNG tokens", () => {
    const a = generateOpaqueToken(32);
    const b = generateOpaqueToken(32);
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(42);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("hashes consistently with SHA-256 hex", () => {
    const digest = sha256Hex("schemio-session-token");
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(sha256Hex("schemio-session-token"));
    expect(digest).not.toBe(sha256Hex("schemio-session-token-2"));
  });

  it("compares strings and hex digests in constant time", () => {
    expect(timingSafeEqualString("abc123", "abc123")).toBe(true);
    expect(timingSafeEqualString("abc123", "abc124")).toBe(false);
    expect(timingSafeEqualString("short", "much-longer-string")).toBe(false);

    const h = sha256Hex("x");
    expect(timingSafeEqualHex(h, h)).toBe(true);
    expect(timingSafeEqualHex(h, sha256Hex("y"))).toBe(false);
    expect(timingSafeEqualHex(h, "abc")).toBe(false);
  });

  it("signs and verifies HMAC-SHA256 payloads and rejects tampering", () => {
    const secret = "test-secret-with-at-least-32-characters-1234";
    const sig = signHmacSha256("user:123", secret);
    expect(verifyHmacSha256("user:123", sig, secret)).toBe(true);
    expect(verifyHmacSha256("user:124", sig, secret)).toBe(false);
    expect(verifyHmacSha256("user:123", sig, "wrong-secret-0123456789012345678901")).toBe(false);
    expect(verifyHmacSha256("user:123", "not-a-hex-digest", secret)).toBe(false);
  });
});

describe("password hashing & 72-byte UTF-8 guard", () => {
  it("rejects short passwords and multi-byte passwords over 72 UTF-8 bytes", () => {
    expect(validatePasswordBytes("short").ok).toBe(false);
    expect(validatePasswordBytes("a".repeat(72)).ok).toBe(true);
    expect(validatePasswordBytes("a".repeat(73)).ok).toBe(false);
    // Devanagari character occupies 3 UTF-8 bytes; 25 chars = 75 bytes > 72
    expect(validatePasswordBytes("अ".repeat(25)).ok).toBe(false);
  });

  it("hashes with bcrypt cost 12 and verifies round-trip", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    expect(hash.startsWith("$2")).toBe(true);
    expect(hash.includes("$12$")).toBe(true);
    expect(await verifyPassword("correct-horse-battery-staple", hash)).toBe(true);
    expect(await verifyPassword("wrong-password-12345", hash)).toBe(false);
    expect(await verifyPassword("a".repeat(80), hash)).toBe(false);
  });
});

describe("sanitizeNextPath open-redirect protection", () => {
  it("allows safe relative paths", () => {
    expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard?tab=eligible#top")).toBe(
      "/dashboard?tab=eligible#top"
    );
  });

  it("blocks external, protocol-relative, backslash, and control-char URLs", () => {
    expect(sanitizeNextPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.example/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard\r\nSet-Cookie:x=1")).toBe("/dashboard");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeNextPath(null)).toBe("/dashboard");
  });
});
