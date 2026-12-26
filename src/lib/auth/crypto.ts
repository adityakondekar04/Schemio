import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const MIN_SECRET_LENGTH = 32;

/**
 * Returns the configured AUTH_SECRET for HMAC operations.
 * Fails loudly in production if missing or shorter than 32 characters.
 */
export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= MIN_SECRET_LENGTH) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `AUTH_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters long.`
    );
  }
  // Explicit development/test fallback so isolated unit tests remain deterministic
  return secret || "schemio-dev-only-secret-do-not-use-in-production-000";
}

/**
 * Generates a CSPRNG opaque token encoded as URL-safe base64.
 * Default 32 bytes = 256 bits of entropy.
 */
export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

/**
 * Computes a lowercase hex-encoded SHA-256 digest.
 */
export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/**
 * Constant-time string comparison that hashes both inputs to fixed-length
 * SHA-256 digests before calling `crypto.timingSafeEqual`, preventing both
 * byte-content and length timing side channels.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

/**
 * Constant-time comparison for equal-length hex-encoded digests.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length % 2 !== 0) {
    return false;
  }
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Signs an arbitrary payload string using HMAC-SHA256 and returns lowercase hex.
 */
export function signHmacSha256(
  payload: string,
  secret: string = getAuthSecret()
): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

/**
 * Verifies a hex-encoded HMAC-SHA256 signature in constant time.
 */
export function verifyHmacSha256(
  payload: string,
  signatureHex: string,
  secret: string = getAuthSecret()
): boolean {
  if (!/^[0-9a-f]{64}$/i.test(signatureHex)) {
    return false;
  }
  const expected = signHmacSha256(payload, secret);
  return timingSafeEqualHex(expected, signatureHex.toLowerCase());
}
