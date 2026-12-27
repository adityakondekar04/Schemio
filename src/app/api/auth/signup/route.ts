import { Prisma } from "@prisma/client";
import { hashPassword } from "@/lib/auth/password";
import { SignUpSchema } from "@/lib/auth/schemas";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { isUniqueConstraintError } from "@/lib/db/locks";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNUP_MAX_PER_MIN = 5;
const ONE_MINUTE_MS = 60_000;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = limit(`auth:signup:${ip}`, SIGNUP_MAX_PER_MIN, ONE_MINUTE_MS);
  if (!rl.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many sign-up attempts. Please wait a minute and try again.",
      429,
      { headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const parsed = await parseBody(req, SignUpSchema);
  if (!parsed.ok) return parsed.response;

  const { name, email, phone, password } = parsed.data;
  const passwordHash = await hashPassword(password);

  let user: { id: string; email: string; name: string; phoneE164: string | null };
  try {
    // Atomic user + initial profile insert without TOCTOU pre-check race;
    // concurrent duplicate sign-ups are serialized by the UNIQUE(email) index.
    user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name,
          email,
          phoneE164: phone,
          passwordHash,
        },
        select: {
          id: true,
          email: true,
          name: true,
          phoneE164: true,
        },
      });

      await tx.userProfile.create({
        data: {
          userId: created.id,
          profileJson: {
            name: created.name,
            phone,
          } as Prisma.InputJsonValue,
          preferencesJson: {
            language: "en",
            role: "self",
          } as Prisma.InputJsonValue,
          version: 1,
        },
      });

      return created;
    });
  } catch (error) {
    if (isUniqueConstraintError(error, "email")) {
      return fail(
        "EMAIL_TAKEN",
        "An account with this email already exists.",
        409
      );
    }
    throw error;
  }

  const session = await createSession(user.id, req.headers.get("user-agent"));
  await setSessionCookie(session.rawToken, session.expiresAt);

  return ok({ user }, { status: 201 });
}
