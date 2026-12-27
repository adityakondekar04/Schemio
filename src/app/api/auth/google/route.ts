import { NextResponse } from "next/server";
import {
  buildGoogleAuthorizationUrl,
  buildGoogleOAuthCookieOptions,
  createGoogleOAuthTransaction,
  encodeSignedOAuthState,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS,
  GOOGLE_OAUTH_COOKIE_NAME,
  resolveAppOrigin,
  type GoogleOAuthMode,
} from "@/lib/auth/google";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import { getClientIp } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GOOGLE_START_MAX_PER_MIN = 20;
const ONE_MINUTE_MS = 60_000;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode: GoogleOAuthMode =
    url.searchParams.get("mode") === "signup" ? "signup" : "signin";
  const next = sanitizeNextPath(url.searchParams.get("next"), "/dashboard");
  const errorTarget = mode === "signup" ? "/signup" : "/signin";
  const appOrigin = resolveAppOrigin(req);

  const ip = getClientIp(req);
  const rl = limit(
    `auth:google:start:${ip}`,
    GOOGLE_START_MAX_PER_MIN,
    ONE_MINUTE_MS
  );
  if (!rl.allowed) {
    const res = NextResponse.redirect(
      new URL(`${errorTarget}?error=rate_limited`, appOrigin)
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const config = getGoogleOAuthConfig(req);
  if (!config) {
    const res = NextResponse.redirect(
      new URL(`${errorTarget}?error=google_not_configured`, appOrigin)
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const { payload, codeChallenge } = createGoogleOAuthTransaction({
    next,
    mode,
  });
  const signedCookie = encodeSignedOAuthState(payload);
  const authUrl = buildGoogleAuthorizationUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state: payload.state,
    nonce: payload.nonce,
    codeChallenge,
  });

  const response = NextResponse.redirect(authUrl);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(
    GOOGLE_OAUTH_COOKIE_NAME,
    signedCookie,
    buildGoogleOAuthCookieOptions(GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS)
  );
  return response;
}
