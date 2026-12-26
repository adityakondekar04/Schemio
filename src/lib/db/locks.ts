import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type TransactionClient = Prisma.TransactionClient;

/**
 * Deterministically maps a (namespace, key) string pair to a signed 64-bit
 * integer suitable for PostgreSQL `pg_advisory_xact_lock(bigint)`.
 *
 * Uses the first 8 bytes of SHA-256 interpreted as a big-endian signed int64
 * to minimize cross-key collision probability compared to 32-bit hashes.
 */
export function deriveAdvisoryLockKey(namespace: string, key: string): bigint {
  const digest = createHash("sha256")
    .update(namespace)
    .update("\0")
    .update(key)
    .digest();
  return digest.readBigInt64BE(0);
}

/**
 * Runs `fn` inside a PostgreSQL transaction protected by a transaction-scoped
 * advisory lock (`pg_advisory_xact_lock`). The lock is automatically released
 * on commit or rollback, making it safe for Neon / PgBouncer transaction pooling.
 */
export async function withAdvisoryLock<T>(
  namespace: string,
  key: string,
  fn: (tx: TransactionClient) => Promise<T>,
  client: PrismaClient = prisma
): Promise<T> {
  const lockId = deriveAdvisoryLockKey(namespace, key);

  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockId})`;
    return fn(tx);
  });
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Detects transient PostgreSQL serialization failures / deadlocks
 * (Prisma P2034, SQLSTATE 40001 serialization_failure, 40P01 deadlock_detected).
 */
export function isRetryableTxError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034") return true;
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code);
    if (code === "40001" || code === "40P01") return true;
  }
  return false;
}

/**
 * Detects PostgreSQL unique constraint violations (Prisma P2002).
 */
export function isUniqueConstraintError(
  error: unknown,
  targetField?: string
): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }
  if (!targetField) return true;
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.includes(targetField);
  if (typeof target === "string") return target.includes(targetField);
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a Prisma interactive transaction with Serializable isolation by
 * default and retries transient write conflicts using exponential backoff
 * with full jitter.
 */
export async function withSerializableRetry<T>(
  fn: (tx: TransactionClient) => Promise<T>,
  options: RetryOptions = {},
  client: PrismaClient = prisma
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 25;
  const maxDelayMs = options.maxDelayMs ?? 400;
  const isolationLevel =
    options.isolationLevel ?? Prisma.TransactionIsolationLevel.Serializable;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await client.$transaction(fn, { isolationLevel });
    } catch (error) {
      lastError = error;
      if (!isRetryableTxError(error) || attempt === maxAttempts) {
        throw error;
      }
      const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitteredDelay = Math.floor(Math.random() * cap);
      await sleep(jitteredDelay);
    }
  }

  throw lastError;
}
