import bcrypt from "bcryptjs";

export const BCRYPT_COST = 12;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;

// Precomputed valid bcrypt cost-12 hash for a random sentinel string.
// Used when signing in with an unknown email so response time matches real verification.
const DUMMY_BCRYPT_HASH =
  "$2b$12$CwTycUXWue0Thq9StjUM0uJ8uE2b8G2sZ5p7d0K8v3n5r4m6x2y1q";

/**
 * Returns the UTF-8 byte length of a string (bcrypt truncates silently after 72 bytes).
 */
export function getUtf8ByteLength(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

/**
 * Validates that a password fits within bcrypt's 72-byte UTF-8 ceiling.
 */
export function validatePasswordBytes(password: string): {
  ok: boolean;
  error?: string;
} {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (getUtf8ByteLength(password) > MAX_PASSWORD_BYTES) {
    return {
      ok: false,
      error: `Password must be at most ${MAX_PASSWORD_BYTES} bytes.`,
    };
  }
  return { ok: true };
}

/**
 * Hashes a plaintext password using bcrypt at cost 12.
 * Throws if the password violates minimum length or bcrypt's 72-byte UTF-8 limit.
 */
export async function hashPassword(plain: string): Promise<string> {
  const check = validatePasswordBytes(plain);
  if (!check.ok) {
    throw new Error(check.error ?? "Invalid password.");
  }
  return bcrypt.hash(plain, BCRYPT_COST);
}

/**
 * Verifies a plaintext password against a stored bcrypt hash.
 * Rejects passwords exceeding 72 UTF-8 bytes so silently truncated inputs never match.
 */
export async function verifyPassword(
  plain: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || getUtf8ByteLength(plain) > MAX_PASSWORD_BYTES) {
    await verifyDummyPassword(plain);
    return false;
  }
  return bcrypt.compare(plain, storedHash);
}

/**
 * Runs a constant-cost bcrypt comparison against a dummy hash to equalize
 * sign-in latency for unknown emails and prevent account enumeration.
 */
export async function verifyDummyPassword(plain: string): Promise<void> {
  const bounded = plain.slice(0, MAX_PASSWORD_BYTES);
  await bcrypt.compare(bounded, DUMMY_BCRYPT_HASH);
}
