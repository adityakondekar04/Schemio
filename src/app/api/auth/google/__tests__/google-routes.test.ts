import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGoogleOAuthTransaction,
  encodeSignedOAuthState,
  GOOGLE_OAUTH_COOKIE_NAME,
} from "@/lib/auth/google";

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    createSession: vi.fn().mockResolvedValue({
      rawToken: "session-token-1234567890-abcdef",
      expiresAt: new Date(Date.now() + 86_400_000),
    }),
  };
});

describe("Google OAuth route handlers", () => {
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.AUTH_SECRET = "test-route-secret-at-least-32-characters-long";
    vi.clearAllMocks();
  });

  it("redirects with error when Google OAuth env vars are missing", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const { GET } = await import("../route");
    const req = new Request("http://localhost:3000/api/auth/google?mode=signup", {
      headers: { "x-forwarded-for": "10.0.0.1" },
    });

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/signup?error=google_not_configured"
    );
  });

  it("starts Google OAuth with PKCE, state cookie, and sanitized next", async () => {
    const { GET } = await import("../route");
    const req = new Request(
      "http://localhost:3000/api/auth/google?mode=signin&next=%2Fdashboard%3Ftab%3Dsaved",
      { headers: { "x-forwarded-for": "10.0.0.2" } }
    );

    const res = await GET(req);
    expect(res.status).toBe(307);

    const location = new URL(res.headers.get("location")!);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/google/callback"
    );

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${GOOGLE_OAUTH_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Path=/api/auth/google");
  });

  it("rejects callback when CSRF state does not match signed cookie and clears cookie", async () => {
    const { GET } = await import("../callback/route");
    const { payload } = createGoogleOAuthTransaction({
      next: "/dashboard",
      mode: "signin",
    });
    const signed = encodeSignedOAuthState(payload);

    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?code=abc&state=wrong-state",
      {
        headers: {
          "x-forwarded-for": "10.0.0.3",
          cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${signed}`,
        },
      }
    );

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/signin?error=google_auth_failed"
    );
    expect(res.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });

  it("handles user cancelling Google consent cleanly", async () => {
    const { GET } = await import("../callback/route");
    const { payload } = createGoogleOAuthTransaction({
      next: "/dashboard",
      mode: "signup",
    });
    const signed = encodeSignedOAuthState(payload);

    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?error=access_denied",
      {
        headers: {
          "x-forwarded-for": "10.0.0.4",
          cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${signed}`,
        },
      }
    );

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/signup?error=google_cancelled"
    );
    expect(res.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });
});
