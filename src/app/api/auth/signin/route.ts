import { verifyDummyPassword, verifyPassword } from "@/lib/auth/password";
import { SignInSchema } from "@/lib/auth/schemas";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { fail, getClientIp, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNIN_MAX_PER_MIN = 10;
const ONE_MINUTE_MS = 60_000;

function invalidCredentialsResponse() {
  return fail("INVALID_CREDENTIALS", "Invalid email or password.", 401);
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const parsed = await parseBody(req, SignInSchema);
  if (!parsed.ok) return parsed.response;

  const { email, password } = parsed.data;
  const rl = limit(
    `auth:signin:${ip}:${email}`,
    SIGNIN_MAX_PER_MIN,
    ONE_MINUTE_MS
  );
  if (!rl.allowed) {
    return fail(
      "RATE_LIMITED",
      "Too many sign-in attempts. Please wait a minute and try again.",
      429,
      { headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
    },
  });

  if (!user || !user.passwordHash) {
    // Equalize latency against existing accounts to prevent email enumeration
    await verifyDummyPassword(password);
    return invalidCredentialsResponse();
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return invalidCredentialsResponse();
  }

  // Always mint a brand-new opaque session token on sign-in (prevents fixation)
  const session = await createSession(user.id, req.headers.get("user-agent"));
  await setSessionCookie(session.rawToken, session.expiresAt);

  return ok({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
    },
  });
}
