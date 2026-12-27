import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { z } from "zod";
import { isUniqueConstraintError } from "@/lib/db/locks";
import { prisma } from "@/lib/prisma";
import {
  generateOpaqueToken,
  getAuthSecret,
  signHmacSha256,
  timingSafeEqualString,
  verifyHmacSha256,
} from "./crypto";
import { sanitizeNextPath } from "./redirect";

export const GOOGLE_OAUTH_COOKIE_NAME = "schemio_google_oauth";
export const GOOGLE_OAUTH_COOKIE_PATH = "/api/auth/google";
export const GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS = 600;

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const DEFAULT_TOKEN_TIMEOUT_MS = 10_000;

export type GoogleOAuthMode = "signin" | "signup";

export type GoogleAuthErrorCode =
  | "NOT_CONFIGURED"
  | "INVALID_STATE"
  | "TOKEN_EXCHANGE_FAILED"
  | "INVALID_ID_TOKEN"
  | "EMAIL_UNVERIFIED"
  | "ACCOUNT_CONFLICT";

export class GoogleAuthError extends Error {
  constructor(
    public readonly code: GoogleAuthErrorCode,
    message: string
  ) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

export const GoogleOAuthStateSchema = z.object({
  state: z.string().min(16),
  nonce: z.string().min(16),
  codeVerifier: z.string().min(43),
  next: z.string(),
  mode: z.enum(["signin", "signup"]),
  exp: z.number().int().positive(),
});

export type GoogleOAuthState = z.infer<typeof GoogleOAuthStateSchema>;

const GoogleTokenResponseSchema = z.object({
  id_token: z.string().min(10),
  access_token: z.string().optional(),
  token_type: z.string().optional(),
  expires_in: z.number().optional(),
});

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  appOrigin: string;
  redirectUri: string;
}

export interface GoogleIdentityClaims {
  sub: string;
  email: string;
  emailVerified: true;
  name: string;
}

export interface ResolvedGoogleUser {
  user: {
    id: string;
    email: string;
    name: string;
  };
  isNewUser: boolean;
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getGoogleJwks() {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  }
  return cachedJwks;
}

/**
 * Resolves the canonical app origin used for redirect URIs and post-auth
 * navigation. Prefers NEXT_PUBLIC_APP_URL so OAuth redirect URIs match
 * Google Cloud Console exactly.
 */
export function resolveAppOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request origin if malformed in dev
    }
  }
  return new URL(req.url).origin;
}

/**
 * Reads Google OAuth configuration from environment variables.
 * Returns null if client ID or secret is missing.
 */
export function getGoogleOAuthConfig(req: Request): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }
  const appOrigin = resolveAppOrigin(req);
  const redirectUri = new URL("/api/auth/google/callback", appOrigin).toString();
  return { clientId, clientSecret, appOrigin, redirectUri };
}

/**
 * Returns cookie attributes scoped narrowly to /api/auth/google.
 */
export function buildGoogleOAuthCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: GOOGLE_OAUTH_COOKIE_PATH,
    maxAge: maxAgeSeconds,
    ...(maxAgeSeconds === 0 ? { expires: new Date(0) } : {}),
  };
}

/**
 * Generates fresh CSRF state, OIDC nonce, and PKCE S256 verifier/challenge.
 */
export function createGoogleOAuthTransaction(options: {
  next: string;
  mode: GoogleOAuthMode;
  nowMs?: number;
}): { payload: GoogleOAuthState; codeChallenge: string } {
  const nowMs = options.nowMs ?? Date.now();
  const codeVerifier = generateOpaqueToken(32);
  const payload: GoogleOAuthState = {
    state: generateOpaqueToken(32),
    nonce: generateOpaqueToken(32),
    codeVerifier,
    next: sanitizeNextPath(options.next, "/dashboard"),
    mode: options.mode,
    exp: nowMs + GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS * 1000,
  };
  return {
    payload,
    codeChallenge: computeCodeChallenge(codeVerifier),
  };
}

/**
 * Computes RFC 7636 PKCE S256 challenge for an ASCII code_verifier.
 */
export function computeCodeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

/**
 * Serializes and HMAC-signs the transient OAuth cookie payload so `state`,
 * `nonce`, `codeVerifier`, `next`, and `mode` cannot be tampered with.
 */
export function encodeSignedOAuthState(
  payload: GoogleOAuthState,
  secret: string = getAuthSecret()
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = signHmacSha256(encoded, secret);
  return `${encoded}.${signature}`;
}

/**
 * Verifies the HMAC signature, structure, and expiration of the OAuth cookie.
 */
export function decodeSignedOAuthState(
  rawCookie: string | undefined,
  options?: { nowMs?: number; secret?: string }
): GoogleOAuthState | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const secret = options?.secret ?? getAuthSecret();
  if (!verifyHmacSha256(encoded, sig, secret)) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const parsed = GoogleOAuthStateSchema.safeParse(parsedJson);
  if (!parsed.success) return null;

  const nowMs = options?.nowMs ?? Date.now();
  if (parsed.data.exp <= nowMs) return null;

  return {
    ...parsed.data,
    next: sanitizeNextPath(parsed.data.next, "/dashboard"),
  };
}

/**
 * Builds the Google OAuth 2.0 authorization URL with PKCE S256 and OIDC nonce.
 */
export function buildGoogleAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/**
 * Exchanges an authorization code and PKCE verifier for Google tokens.
 */
export async function exchangeGoogleCode(params: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<{ idToken: string }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  let res: Response;
  try {
    res = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(params.timeoutMs ?? DEFAULT_TOKEN_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new GoogleAuthError(
      "TOKEN_EXCHANGE_FAILED",
      "Could not reach Google token service."
    );
  }

  if (!res.ok) {
    throw new GoogleAuthError(
      "TOKEN_EXCHANGE_FAILED",
      `Google token exchange failed with status ${res.status}.`
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await res.json();
  } catch {
    throw new GoogleAuthError(
      "TOKEN_EXCHANGE_FAILED",
      "Google token response was not valid JSON."
    );
  }

  const parsed = GoogleTokenResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new GoogleAuthError(
      "TOKEN_EXCHANGE_FAILED",
      "Google token response did not contain a valid ID token."
    );
  }

  return { idToken: parsed.data.id_token };
}

export type VerifyJwtFn = (
  idToken: string,
  options: { clientId: string }
) => Promise<JWTPayload>;

async function defaultVerifyJwt(
  idToken: string,
  options: { clientId: string }
): Promise<JWTPayload> {
  const { payload } = await jwtVerify(idToken, getGoogleJwks(), {
    issuer: GOOGLE_ISSUERS,
    audience: options.clientId,
    algorithms: ["RS256"],
  });
  return payload;
}

/**
 * Verifies Google's signed OIDC ID token and enforces `email_verified === true`
 * plus constant-time `nonce` matching.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  options: {
    clientId: string;
    expectedNonce: string;
    verifyImpl?: VerifyJwtFn;
  }
): Promise<GoogleIdentityClaims> {
  const verify = options.verifyImpl ?? defaultVerifyJwt;

  let payload: JWTPayload;
  try {
    payload = await verify(idToken, { clientId: options.clientId });
  } catch {
    throw new GoogleAuthError(
      "INVALID_ID_TOKEN",
      "Could not verify Google identity token."
    );
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  if (!sub) {
    throw new GoogleAuthError(
      "INVALID_ID_TOKEN",
      "Google token is missing subject identifier."
    );
  }

  const rawEmail = typeof payload.email === "string" ? payload.email : "";
  const email = rawEmail.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new GoogleAuthError(
      "INVALID_ID_TOKEN",
      "Google token is missing a valid email address."
    );
  }

  if (payload.email_verified !== true) {
    throw new GoogleAuthError(
      "EMAIL_UNVERIFIED",
      "Your Google email address must be verified."
    );
  }

  const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!tokenNonce || !timingSafeEqualString(tokenNonce, options.expectedNonce)) {
    throw new GoogleAuthError(
      "INVALID_ID_TOKEN",
      "Google identity token nonce mismatch."
    );
  }

  const rawName = typeof payload.name === "string" ? payload.name.trim() : "";
  const fallbackName = email.split("@")[0] || "Citizen";
  const name = (rawName || fallbackName).slice(0, 120);

  return {
    sub,
    email,
    emailVerified: true,
    name,
  };
}

/**
 * Resolves a verified Google identity to a Schemio user inside a transaction:
 * 1. Matches existing user by immutable `googleSub`.
 * 2. Otherwise links to existing account with matching verified email (if not
 *    already bound to a different Google subject).
 * 3. Otherwise creates a new passwordless User + default UserProfile.
 */
export async function resolveGoogleUser(
  claims: GoogleIdentityClaims,
  client: PrismaClient = prisma
): Promise<ResolvedGoogleUser> {
  try {
    return await client.$transaction(async (tx) => {
      const bySub = await tx.user.findUnique({
        where: { googleSub: claims.sub },
        select: { id: true, email: true, name: true },
      });
      if (bySub) {
        return { user: bySub, isNewUser: false };
      }

      const byEmail = await tx.user.findUnique({
        where: { email: claims.email },
        select: { id: true, email: true, name: true, googleSub: true },
      });
      if (byEmail) {
        if (byEmail.googleSub && byEmail.googleSub !== claims.sub) {
          throw new GoogleAuthError(
            "ACCOUNT_CONFLICT",
            "This email is already linked to a different Google account."
          );
        }
        const linked = await tx.user.update({
          where: { id: byEmail.id },
          data: { googleSub: claims.sub },
          select: { id: true, email: true, name: true },
        });
        return { user: linked, isNewUser: false };
      }

      const created = await tx.user.create({
        data: {
          email: claims.email,
          name: claims.name,
          passwordHash: null,
          googleSub: claims.sub,
        },
        select: { id: true, email: true, name: true },
      });

      await tx.userProfile.create({
        data: {
          userId: created.id,
          profileJson: { name: created.name } as Prisma.InputJsonValue,
          preferencesJson: {
            language: "en",
            role: "self",
          } as Prisma.InputJsonValue,
          version: 1,
        },
      });

      return { user: created, isNewUser: true };
    });
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      throw error;
    }
    // Handle concurrent first-time callback race cleanly
    if (isUniqueConstraintError(error)) {
      const existing = await client.user.findUnique({
        where: { googleSub: claims.sub },
        select: { id: true, email: true, name: true },
      });
      if (existing) {
        return { user: existing, isNewUser: false };
      }
      throw new GoogleAuthError(
        "ACCOUNT_CONFLICT",
        "Could not link Google account due to a conflicting account."
      );
    }
    throw error;
  }
}
