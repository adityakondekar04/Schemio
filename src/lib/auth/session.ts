import { cookies } from "next/headers";
import { withAdvisoryLock } from "@/lib/db/locks";
import { prisma } from "@/lib/prisma";
import { generateOpaqueToken, sha256Hex } from "./crypto";

export const SESSION_COOKIE_NAME = "schemio_session";
export const SESSION_TTL_DAYS = 30;
export const SESSION_ROTATE_THRESHOLD_DAYS = 7;
export const MAX_CONCURRENT_SESSIONS = 5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export interface CreatedSession {
  rawToken: string;
  expiresAt: Date;
}

function computeExpiryDate(from: Date = new Date()): Date {
  return new Date(from.getTime() + SESSION_TTL_DAYS * MS_PER_DAY);
}

export function buildSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

/**
 * Creates a new CSPRNG session token, stores only its SHA-256 hash in Postgres,
 * and atomically prunes expired or excess concurrent sessions for the user
 * under a per-user transaction advisory lock.
 */
export async function createSession(
  userId: string,
  userAgent?: string | null
): Promise<CreatedSession> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = computeExpiryDate(now);
  const trimmedAgent = userAgent ? userAgent.slice(0, 512) : null;

  await withAdvisoryLock("auth_sessions", userId, async (tx) => {
    // 1. Prune expired sessions for this user
    await tx.authSession.deleteMany({
      where: {
        userId,
        expiresAt: { lte: now },
      },
    });

    // 2. Enforce concurrent session cap by evicting oldest sessions first
    const existing = await tx.authSession.findMany({
      where: { userId },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });

    if (existing.length >= MAX_CONCURRENT_SESSIONS) {
      const idsToEvict = existing
        .slice(MAX_CONCURRENT_SESSIONS - 1)
        .map((s) => s.id);
      if (idsToEvict.length > 0) {
        await tx.authSession.deleteMany({
          where: { id: { in: idsToEvict } },
        });
      }
    }

    // 3. Insert hashed session token (raw token never hits the database)
    await tx.authSession.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        userAgent: trimmedAgent,
      },
    });
  });

  return { rawToken, expiresAt };
}

/**
 * Writes the HttpOnly session cookie using Next.js 15 async cookies().
 */
export async function setSessionCookie(
  rawToken: string,
  expiresAt: Date
): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, rawToken, buildSessionCookieOptions(expiresAt));
}

/**
 * Clears the session cookie on sign-out or invalidation.
 */
export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(0),
    maxAge: 0,
  });
}

/**
 * Resolves the currently authenticated user from the session cookie.
 * Always projects `{ id, email, name }` — never selects `passwordHash`.
 * Applies sliding-window renewal when less than 7 days remain.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken || rawToken.length < 16) {
    return null;
  }

  const tokenHash = sha256Hex(rawToken);
  const now = new Date();

  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt.getTime() <= now.getTime()) {
    await prisma.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }

  // Sliding expiration renewal without writing on every request
  const remainingMs = session.expiresAt.getTime() - now.getTime();
  if (remainingMs < SESSION_ROTATE_THRESHOLD_DAYS * MS_PER_DAY) {
    const renewedExpiry = computeExpiryDate(now);
    await prisma.authSession
      .update({
        where: { id: session.id },
        data: { expiresAt: renewedExpiry },
      })
      .catch(() => {
        // Ignore benign race if session was signed out concurrently
      });
  }

  return session.user;
}

/**
 * Revokes the current session token hash in Postgres and clears the cookie.
 */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;

  if (rawToken) {
    const tokenHash = sha256Hex(rawToken);
    await prisma.authSession.deleteMany({ where: { tokenHash } });
  }

  await clearSessionCookie();
}

/**
 * Revokes every active session belonging to a user (e.g., password reset).
 */
export async function destroyAllUserSessions(userId: string): Promise<number> {
  const result = await prisma.authSession.deleteMany({ where: { userId } });
  return result.count;
}
