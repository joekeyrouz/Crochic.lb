import { describe, expect, it } from "vitest";
import type { User } from "@db/schema";
import { appRouter } from "./router";

const adminUser = {
  id: 1,
  unionId: "admin@example.test",
  name: "Test Admin",
  email: "admin@example.test",
  avatar: null,
  passwordHash: null,
  role: "admin" as const,
  sessionVersion: 0,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  lastSignInAt: new Date("2026-01-01T00:00:00.000Z"),
};

const groupInput = {
  productId: 1,
  name: "Accessories",
  selectionType: "single" as const,
  required: false,
  minSelections: 0,
  maxSelections: 1,
};

function caller(
  user: User | undefined,
  authMethod: string | undefined,
) {
  return appRouter.createCaller({
    req: new Request("http://localhost/api/trpc"),
    resHeaders: new Headers(),
    user,
    authMethod,
  });
}

describe("product add-on admin procedures", () => {
  it("denies unauthenticated and non-admin add-on configuration", async () => {
    await expect(
      caller(undefined, undefined).admin.createProductAddOnGroup(groupInput),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    await expect(
      caller(
        { ...adminUser, role: "user" },
        "google",
      ).admin.createProductAddOnGroup(groupInput),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires the password-based admin authentication method", async () => {
    await expect(
      caller(adminUser, "google").admin.createProductAddOnGroup(groupInput),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects single-selection groups that permit multiple selections", async () => {
    await expect(
      caller(adminUser, "admin_password").admin.createProductAddOnGroup({
        ...groupInput,
        maxSelections: 2,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects maximum counts below the configured minimum", async () => {
    await expect(
      caller(adminUser, "admin_password").admin.createProductAddOnGroup({
        ...groupInput,
        selectionType: "multiple",
        minSelections: 2,
        maxSelections: 1,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects negative option prices", async () => {
    await expect(
      caller(adminUser, "admin_password").admin.createProductAddOnOption({
        groupId: 1,
        name: "Invalid option",
        additionalPrice: -1,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
