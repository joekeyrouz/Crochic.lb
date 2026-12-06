import { Hono } from "hono";
import { SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Paths, Session } from "@contracts/constants";
import { getSessionCookieOptions } from "./lib/cookies";

let createGoogleLoginHandler: typeof import("./auth").createGoogleLoginHandler;
let createGoogleCallbackHandler: typeof import("./auth").createGoogleCallbackHandler;
let signSessionToken: typeof import("./session").signSessionToken;
let verifySessionToken: typeof import("./session").verifySessionToken;
let authRouter: typeof import("./auth-router").authRouter;

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeAll(async () => {
  ({ createGoogleLoginHandler, createGoogleCallbackHandler } =
    await import("./auth"));
  ({ signSessionToken, verifySessionToken } = await import("./session"));
  ({ authRouter } = await import("./auth-router"));
  process.env.GOOGLE_CLIENT_ID = "test-google-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  process.env.SESSION_SECRET = "test-session-secret-long-enough-for-hmac";
});

describe("Google sign-in", () => {
  it("starts OAuth with CSRF state, nonce, and PKCE", async () => {
    const app = new Hono();
    app.get(Paths.googleLogin, createGoogleLoginHandler());

    const response = await app.request(
      `http://localhost:3000${Paths.googleLogin}`,
      { headers: { host: "localhost:3000" } },
    );
    const location = response.headers.get("location");
    const setCookie = response.headers.get("set-cookie") ?? "";

    expect(response.status).toBe(302);
    expect(location).not.toBeNull();
    const authorizationUrl = new URL(location!);
    expect(authorizationUrl.origin).toBe("https://accounts.google.com");
    expect(authorizationUrl.pathname).toBe("/o/oauth2/v2/auth");
    expect(authorizationUrl.searchParams.get("client_id")).toBe(
      "test-google-client",
    );
    expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(
      `http://localhost:3000${Paths.googleCallback}`,
    );
    expect(authorizationUrl.searchParams.get("scope")).toBe(
      "openid email profile",
    );
    expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe(
      "S256",
    );
    expect(authorizationUrl.searchParams.get("state")).toBeTruthy();
    expect(authorizationUrl.searchParams.get("nonce")).toBeTruthy();
    expect(authorizationUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(setCookie).toContain("crochic_google_oauth=");
    expect(setCookie).toContain(`Path=${Paths.googleCallback}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
  });

  it("uses HTTPS forwarded by the hosting proxy in the callback URI", async () => {
    const app = new Hono();
    app.get(Paths.googleLogin, createGoogleLoginHandler());
    const response = await app.request(
      `http://shop.example.test${Paths.googleLogin}`,
      {
        headers: {
          host: "shop.example.test",
          "x-forwarded-proto": "https",
        },
      },
    );

    const authorizationUrl = new URL(response.headers.get("location")!);
    expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(
      `https://shop.example.test${Paths.googleCallback}`,
    );
  });

  it("uses the configured callback URI regardless of the incoming host", async () => {
    vi.stubEnv(
      "GOOGLE_REDIRECT_URI",
      "https://shop.example.test/api/auth/google/callback",
    );
    const app = new Hono();
    app.get(Paths.googleLogin, createGoogleLoginHandler());
    const response = await app.request(
      `http://internal-host${Paths.googleLogin}`,
      { headers: { host: "internal-host" } },
    );

    const authorizationUrl = new URL(response.headers.get("location")!);
    expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(
      "https://shop.example.test/api/auth/google/callback",
    );
  });

  it("rejects callbacks with a mismatched state", async () => {
    const app = new Hono();
    app.get(Paths.googleCallback, createGoogleCallbackHandler());
    const oauthCookie = encodeURIComponent(
      JSON.stringify({
        state: "expected-state",
        nonce: "nonce",
        verifier: "verifier",
      }),
    );
    const response = await app.request(
      `${Paths.googleCallback}?code=test-code&state=wrong-state`,
      { headers: { cookie: `crochic_google_oauth=${oauthCookie}` } },
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/login?error=invalid_oauth_state",
    );
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("session tokens", () => {
  it("signs and verifies a short-lived application session", async () => {
    const token = await signSessionToken({
      unionId: "customer@example.com",
      clientId: "email_otp",
    });

    await expect(verifySessionToken(token)).resolves.toEqual({
      unionId: "customer@example.com",
      clientId: "email_otp",
      sessionVersion: 0,
    });
    await expect(verifySessionToken("invalid")).resolves.toBeNull();
  });

  it("round-trips a versioned session token", async () => {
    const token = await signSessionToken({
      unionId: "customer@example.com",
      clientId: "email_otp",
      sessionVersion: 4,
    });

    await expect(verifySessionToken(token)).resolves.toEqual({
      unionId: "customer@example.com",
      clientId: "email_otp",
      sessionVersion: 4,
    });
  });

  describe("session cookie security", () => {
    it("uses secure cookies for public hosts and allows local HTTP testing", () => {
      expect(
        getSessionCookieOptions(new Headers({ host: "crochic.shop" })).secure,
      ).toBe(true);
      expect(
        getSessionCookieOptions(new Headers({ host: "127.0.0.1:9998" })).secure,
      ).toBe(false);
    });
  });

  it("rejects expired session tokens", async () => {
    const token = await new SignJWT({
      unionId: "customer@example.com",
      clientId: "email_otp",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(1)
      .sign(
        new TextEncoder().encode("test-session-secret-long-enough-for-hmac"),
      );

    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it("clears the session cookie on logout", async () => {
    const resHeaders = new Headers();
    const caller = authRouter.createCaller({
      req: new Request("http://localhost/api/trpc"),
      resHeaders,
    });

    await caller.logout();

    expect(resHeaders.get("set-cookie")).toContain(`${Session.cookieName}=`);
    expect(resHeaders.get("set-cookie")).toContain("Max-Age=0");
    expect(resHeaders.get("set-cookie")).toContain("HttpOnly");
  });
});
