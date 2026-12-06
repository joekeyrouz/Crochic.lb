import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { Session } from "@contracts/constants";
import { users } from "@db/schema";
import { authenticateRequest } from "./auth";
import { authRouter } from "./auth-router";
import { getDb } from "./queries/connection";
import { signSessionToken } from "./session";

const databaseUrl = process.env.CROCHIC_TEST_DATABASE_URL;
const sessionDescribe = databaseUrl ? describe : describe.skip;

if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (
    process.env.NODE_ENV === "production" ||
    url.protocol !== "mysql:" ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    decodeURIComponent(url.pathname.slice(1)) !== "crochic_qa_test"
  ) {
    throw new Error(
      "Session integration tests require the local crochic_qa_test database.",
    );
  }
}

sessionDescribe("session revocation with isolated MySQL", () => {
  it("rejects a copied session token after logout", async () => {
    process.env.DATABASE_URL = databaseUrl!;
    const db = getDb();
    const unionId = `qa-session-${randomUUID()}@example.test`;
    const [inserted] = await db
      .insert(users)
      .values({ unionId, email: unionId })
      .$returningId();

    try {
      const user = await db.query.users.findFirst({
        where: eq(users.id, inserted.id),
      });
      if (!user) throw new Error("Session test user was not persisted.");

      const copiedToken = await signSessionToken({
        unionId: user.unionId,
        clientId: "email_otp",
        sessionVersion: user.sessionVersion,
      });
      const headers = new Headers({
        cookie: `${Session.cookieName}=${copiedToken}`,
      });

      await expect(authenticateRequest(headers)).resolves.toMatchObject({
        user: { id: inserted.id },
      });

      const responseHeaders = new Headers();
      const caller = authRouter.createCaller({
        req: new Request("http://localhost/api/trpc", { headers }),
        resHeaders: responseHeaders,
        user,
        authMethod: "email_otp",
      });
      await caller.logout();

      expect(responseHeaders.get("set-cookie")).toContain("Max-Age=0");
      await expect(authenticateRequest(headers)).rejects.toThrow(
        "Session token has been revoked.",
      );
    } finally {
      await db.delete(users).where(eq(users.id, inserted.id));
    }
  });
});
