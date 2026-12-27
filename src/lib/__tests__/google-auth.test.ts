import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  buildGoogleAuthorizationUrl,
  computeCodeChallenge,
  createGoogleOAuthTransaction,
  decodeSignedOAuthState,
  encodeSignedOAuthState,
  exchangeGoogleCode,
  GoogleAuthError,
  resolveGoogleUser,
  verifyGoogleIdToken,
} from "@/lib/auth/google";

const TEST_SECRET = "test-google-oauth-secret-at-least-32-chars-long";

describe("Google OAuth helpers", () => {
  it("computes RFC 7636 PKCE S256 challenge", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const expected = createHash("sha256").update(verifier, "ascii").digest("base64url");
    expect(computeCodeChallenge(verifier)).toBe(expected);
  });

  it("round-trips a signed OAuth cookie and sanitizes open redirects", () => {
    const now = 1_700_000_000_000;
    const { payload, codeChallenge } = createGoogleOAuthTransaction({
      next: "https://evil.example/steal",
      mode: "signup",
      nowMs: now,
    });
    expect(payload.next).toBe("/dashboard");
    expect(payload.mode).toBe("signup");
    expect(codeChallenge).toBe(computeCodeChallenge(payload.codeVerifier));

    const encoded = encodeSignedOAuthState(payload, TEST_SECRET);
    const decoded = decodeSignedOAuthState(encoded, {
      nowMs: now + 5_000,
      secret: TEST_SECRET,
    });
    expect(decoded).toEqual(payload);
  });

  it("rejects tampered, malformed, wrong-secret, or expired OAuth cookies", () => {
    const now = 1_700_000_000_000;
    const { payload } = createGoogleOAuthTransaction({
      next: "/dashboard",
      mode: "signin",
      nowMs: now,
    });
    const encoded = encodeSignedOAuthState(payload, TEST_SECRET);
    const [, sig] = encoded.split(".");

    // Tampered payload
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...payload, mode: "signup" }),
      "utf8"
    ).toString("base64url");
    expect(
      decodeSignedOAuthState(`${forgedPayload}.${sig}`, {
        nowMs: now,
        secret: TEST_SECRET,
      })
    ).toBeNull();

    // Wrong secret
    expect(
      decodeSignedOAuthState(encoded, {
        nowMs: now,
        secret: "another-secret-that-is-also-at-least-32-chars",
      })
    ).toBeNull();

    // Expired
    expect(
      decodeSignedOAuthState(encoded, {
        nowMs: payload.exp + 1,
        secret: TEST_SECRET,
      })
    ).toBeNull();

    // Malformed
    expect(decodeSignedOAuthState("not-valid", { secret: TEST_SECRET })).toBeNull();
    expect(decodeSignedOAuthState(undefined, { secret: TEST_SECRET })).toBeNull();
  });

  it("builds a complete Google authorization URL with PKCE S256 and nonce", () => {
    const authUrl = new URL(
      buildGoogleAuthorizationUrl({
        clientId: "cid.apps.googleusercontent.com",
        redirectUri: "http://localhost:3000/api/auth/google/callback",
        state: "state-value-1234567890",
        nonce: "nonce-value-1234567890",
        codeChallenge: "challenge-abc",
      })
    );

    expect(authUrl.origin).toBe("https://accounts.google.com");
    expect(authUrl.pathname).toBe("/o/oauth2/v2/auth");
    expect(authUrl.searchParams.get("client_id")).toBe("cid.apps.googleusercontent.com");
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/google/callback"
    );
    expect(authUrl.searchParams.get("response_type")).toBe("code");
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("code_challenge")).toBe("challenge-abc");
    expect(authUrl.searchParams.get("state")).toBe("state-value-1234567890");
    expect(authUrl.searchParams.get("nonce")).toBe("nonce-value-1234567890");
    expect(authUrl.searchParams.get("prompt")).toBe("select_account");
  });

  it("exchanges authorization code for id_token and validates failure modes", async () => {
    const okFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id_token: "header.payload.signature" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const exchanged = await exchangeGoogleCode({
      code: "auth-code",
      codeVerifier: "verifier-123",
      clientId: "cid",
      clientSecret: "csecret",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
      fetchImpl: okFetch,
    });
    expect(exchanged.idToken).toBe("header.payload.signature");

    const sentBody = okFetch.mock.calls[0]?.[1]?.body as string;
    expect(sentBody).toContain("grant_type=authorization_code");
    expect(sentBody).toContain("code_verifier=verifier-123");

    const badStatusFetch = vi.fn().mockResolvedValue(
      new Response("invalid_grant", { status: 400 })
    );
    await expect(
      exchangeGoogleCode({
        code: "bad-code",
        codeVerifier: "verifier-123",
        clientId: "cid",
        clientSecret: "csecret",
        redirectUri: "http://localhost:3000/api/auth/google/callback",
        fetchImpl: badStatusFetch,
      })
    ).rejects.toMatchObject({ code: "TOKEN_EXCHANGE_FAILED" });

    const missingTokenFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: "only-access" }), { status: 200 })
    );
    await expect(
      exchangeGoogleCode({
        code: "code",
        codeVerifier: "verifier-123",
        clientId: "cid",
        clientSecret: "csecret",
        redirectUri: "http://localhost:3000/api/auth/google/callback",
        fetchImpl: missingTokenFetch,
      })
    ).rejects.toMatchObject({ code: "TOKEN_EXCHANGE_FAILED" });
  });

  it("verifies Google ID token claims, nonce, and email_verified", async () => {
    const valid = await verifyGoogleIdToken("tok", {
      clientId: "cid",
      expectedNonce: "expected-nonce-123456",
      verifyImpl: async () => ({
        sub: "google-sub-1",
        email: "  Riya.Sharma@Example.com ",
        email_verified: true,
        nonce: "expected-nonce-123456",
        name: "Riya Sharma",
      }),
    });
    expect(valid).toEqual({
      sub: "google-sub-1",
      email: "riya.sharma@example.com",
      emailVerified: true,
      name: "Riya Sharma",
    });

    await expect(
      verifyGoogleIdToken("tok", {
        clientId: "cid",
        expectedNonce: "expected-nonce-123456",
        verifyImpl: async () => ({
          sub: "google-sub-1",
          email: "riya@example.com",
          email_verified: false,
          nonce: "expected-nonce-123456",
        }),
      })
    ).rejects.toMatchObject({ code: "EMAIL_UNVERIFIED" });

    await expect(
      verifyGoogleIdToken("tok", {
        clientId: "cid",
        expectedNonce: "expected-nonce-123456",
        verifyImpl: async () => ({
          sub: "google-sub-1",
          email: "riya@example.com",
          email_verified: true,
          nonce: "wrong-nonce",
        }),
      })
    ).rejects.toMatchObject({ code: "INVALID_ID_TOKEN" });
  });

  it("resolves returning, linked, conflicting, and new Google users transactionally", async () => {
    const claims = {
      sub: "sub-123",
      email: "riya@example.com",
      emailVerified: true as const,
      name: "Riya",
    };

    // 1. Returning user matched by googleSub
    const returningTx = {
      user: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: "u1",
          email: "riya@example.com",
          name: "Riya",
        }),
        update: vi.fn(),
        create: vi.fn(),
      },
      userProfile: { create: vi.fn() },
    };
    const returningClient = {
      $transaction: (fn: (tx: typeof returningTx) => unknown) => fn(returningTx),
    } as unknown as PrismaClient;

    expect(await resolveGoogleUser(claims, returningClient)).toEqual({
      user: { id: "u1", email: "riya@example.com", name: "Riya" },
      isNewUser: false,
    });
    expect(returningTx.user.create).not.toHaveBeenCalled();

    // 2. Existing password user with verified matching email gets linked
    const linkTx = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({
            id: "u2",
            email: "riya@example.com",
            name: "Riya",
            googleSub: null,
          }),
        update: vi.fn().mockResolvedValue({
          id: "u2",
          email: "riya@example.com",
          name: "Riya",
        }),
        create: vi.fn(),
      },
      userProfile: { create: vi.fn() },
    };
    const linkClient = {
      $transaction: (fn: (tx: typeof linkTx) => unknown) => fn(linkTx),
    } as unknown as PrismaClient;

    expect(await resolveGoogleUser(claims, linkClient)).toEqual({
      user: { id: "u2", email: "riya@example.com", name: "Riya" },
      isNewUser: false,
    });
    expect(linkTx.user.update).toHaveBeenCalledWith({
      where: { id: "u2" },
      data: { googleSub: "sub-123" },
      select: { id: true, email: true, name: true },
    });

    // 3. Conflicting Google subject on same email is rejected
    const conflictTx = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({
            id: "u3",
            email: "riya@example.com",
            name: "Riya",
            googleSub: "other-sub",
          }),
        update: vi.fn(),
        create: vi.fn(),
      },
      userProfile: { create: vi.fn() },
    };
    const conflictClient = {
      $transaction: (fn: (tx: typeof conflictTx) => unknown) => fn(conflictTx),
    } as unknown as PrismaClient;

    await expect(resolveGoogleUser(claims, conflictClient)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GoogleAuthError && err.code === "ACCOUNT_CONFLICT"
    );

    // 4. Brand-new user creates passwordless User + default UserProfile
    const newTx = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
        create: vi.fn().mockResolvedValue({
          id: "u4",
          email: "riya@example.com",
          name: "Riya",
        }),
      },
      userProfile: { create: vi.fn().mockResolvedValue({}) },
    };
    const newClient = {
      $transaction: (fn: (tx: typeof newTx) => unknown) => fn(newTx),
    } as unknown as PrismaClient;

    expect(await resolveGoogleUser(claims, newClient)).toEqual({
      user: { id: "u4", email: "riya@example.com", name: "Riya" },
      isNewUser: true,
    });
    expect(newTx.user.create).toHaveBeenCalledWith({
      data: {
        email: "riya@example.com",
        name: "Riya",
        passwordHash: null,
        googleSub: "sub-123",
      },
      select: { id: true, email: true, name: true },
    });
    expect(newTx.userProfile.create).toHaveBeenCalledTimes(1);
  });
});
