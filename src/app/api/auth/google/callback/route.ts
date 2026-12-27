import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqualString } from "@/lib/auth/crypto";
import {
  buildGoogleOAuthCookieOptions,
  decodeSignedOAuthState,
  exchangeGoogleCode,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
  GoogleAuthError,
  resolveAppOrigin,
  resolveGoogleUser,
  verifyGoogleIdToken,
} from "@/lib/auth/google";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import {
  buildSessionCookieOptions,
  createSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getClientIp } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GOOGLE_CALLBACK_MAX_PER_MIN = 20;
const ONE_MINUTE_MS = 60_000;

function redirectWithClearedOAuthCookie(targetUrl: URL): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(
    GOOGLE_OAUTH_COOKIE_NAME,
    "",
    buildGoogleOAuthCookieOptions(0)
  );
  return response;
}

function errorRedirect(
  appOrigin: string,
  page: "/signin" | "/signup",
  errorCode: string
): NextResponse {
  const target = new URL(page, appOrigin);
  target.searchParams.set("error", errorCode);
  return redirectWithClearedOAuthCookie(target);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const appOrigin = resolveAppOrigin(req);

  const rawCookie = req.cookies.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;
  const oauthState = decodeSignedOAuthState(rawCookie);
  const errorPage: "/signin" | "/signup" =
    oauthState?.mode === "signup" ? "/signup" : "/signin";

  const ip = getClientIp(req);
  const rl = limit(
    `auth:google:callback:${ip}`,
    GOOGLE_CALLBACK_MAX_PER_MIN,
    ONE_MINUTE_MS
  );
  if (!rl.allowed) {
    return errorRedirect(appOrigin, errorPage, "rate_limited");
  }

  const googleError = url.searchParams.get("error");
  if (googleError) {
    const code =
      googleError === "access_denied" ? "google_cancelled" : "google_auth_failed";
    return errorRedirect(appOrigin, errorPage, code);
  }

  const config = getGoogleOAuthConfig(req);
  if (!config) {
    return errorRedirect(appOrigin, errorPage, "google_not_configured");
  }

  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  if (
    !oauthState ||
    !code ||
    !returnedState ||
    !timingSafeEqualString(returnedState, oauthState.state)
  ) {
    return errorRedirect(appOrigin, errorPage, "google_auth_failed");
  }

  try {
    const { idToken } = await exchangeGoogleCode({
      code,
      codeVerifier: oauthState.codeVerifier,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
    });

    const claims = await verifyGoogleIdToken(idToken, {
      clientId: config.clientId,
      expectedNonce: oauthState.nonce,
    });

    const { user, isNewUser } = await resolveGoogleUser(claims);
    const session = await createSession(user.id, req.headers.get("user-agent"));

    const destinationPath =
      isNewUser && oauthState.mode === "signup"
        ? "/signup?step=2"
        : sanitizeNextPath(oauthState.next, "/dashboard");

    const response = redirectWithClearedOAuthCookie(
      new URL(destinationPath, config.appOrigin)
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.rawToken,
      buildSessionCookieOptions(session.expiresAt)
    );
    return response;
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      if (error.code === "EMAIL_UNVERIFIED") {
        return errorRedirect(appOrigin, errorPage, "google_email_unverified");
      }
      if (error.code === "ACCOUNT_CONFLICT") {
        return errorRedirect(appOrigin, errorPage, "google_account_conflict");
      }
    }
    console.error("[auth/google/callback] OAuth callback failed:", error);
    return errorRedirect(appOrigin, errorPage, "google_auth_failed");
  }
}
