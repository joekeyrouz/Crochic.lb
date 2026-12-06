import * as jose from "jose";
import { env } from "./lib/env";

export type SessionPayload = {
  unionId: string;
  clientId: string;
  sessionVersion?: number;
};

const JWT_ALG = "HS256";

function getSessionKey() {
  if (env.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters long.");
  }
  return new TextEncoder().encode(env.sessionSecret);
}

export async function signSessionToken(
  payload: SessionPayload,
): Promise<string> {
  return new jose.SignJWT({
    ...payload,
    sessionVersion: payload.sessionVersion ?? 0,
  })
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime("30 days")
    .sign(getSessionKey());
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  if (!token) {
    return null;
  }
  try {
    const { payload } = await jose.jwtVerify(token, getSessionKey(), {
      algorithms: [JWT_ALG],
    });
    const { unionId, clientId, sessionVersion = 0 } = payload;
    if (
      typeof unionId !== "string" ||
      typeof clientId !== "string" ||
      !Number.isSafeInteger(sessionVersion) ||
      typeof sessionVersion !== "number" ||
      sessionVersion < 0
    ) {
      return null;
    }
    return { unionId, clientId, sessionVersion };
  } catch {
    return null;
  }
}
