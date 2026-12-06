import { Session } from "../contracts/constants";
import { signSessionToken } from "../api/session";
import { expect, test } from "./fixtures";

test("admin login, invalid credentials, logout, and copied-token replay", async ({
  page,
  seededAdmin,
  seededProduct,
}) => {
  await page.goto("/admin/products");
  await expect(page.getByRole("heading", { name: "Admin access" })).toBeVisible();
  await page.getByRole("link", { name: "Admin sign in" }).click();

  await page.getByLabel("Email address").fill(seededAdmin.email);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "The email or password is incorrect.",
  );

  const customerToken = await signSessionToken({
    unionId: seededProduct.email,
    clientId: "email_otp",
  });
  await page.context().addCookies([
    {
      name: Session.cookieName,
      value: customerToken,
      url: "http://127.0.0.1:9998",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/products");
  await expect(page.getByRole("heading", { name: "Admin access" })).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill(seededAdmin.email);
  await page.getByLabel("Password").fill(seededAdmin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:9998/admin");
  await expect(
    page.getByRole("heading", { name: "Good day, maker." }),
  ).toBeVisible();

  const [adminCookie] = (await page.context().cookies()).filter(
    (cookie) => cookie.name === Session.cookieName,
  );
  expect(adminCookie?.value).toBeTruthy();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some(
        (cookie) => cookie.name === Session.cookieName,
      ),
    )
    .toBe(false);

  await page.context().addCookies([
    {
      name: Session.cookieName,
      value: adminCookie!.value,
      url: "http://127.0.0.1:9998",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/products");
  await expect(page.getByRole("heading", { name: "Admin access" })).toBeVisible();
});

test("admin modules render without horizontal overflow at mobile, tablet, and desktop sizes", async ({
  page,
  seededAdmin,
}) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill(seededAdmin.email);
  await page.getByLabel("Password").fill(seededAdmin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:9998/admin");
  await expect(
    page.getByRole("heading", { name: "Good day, maker." }),
  ).toBeVisible();

  const modules = [
    { path: "/admin/products", heading: "Products" },
    { path: "/admin/categories", heading: "Collections" },
    { path: "/admin/orders", heading: "Orders" },
    { path: "/admin/customers", heading: /customers/i },
    { path: "/admin/reviews", heading: "Reviews" },
    { path: "/admin/settings", heading: "Settings" },
    { path: "/admin/custom-requests", heading: "Custom Requests" },
    { path: "/admin/custom-gallery", heading: "Custom Gallery" },
  ];

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    for (const module of modules) {
      await page.goto(module.path);
      await expect(
        page.getByRole("heading", { name: module.heading }).first(),
      ).toBeVisible();
      const hasHorizontalOverflow = await page.evaluate(
        "document.documentElement.scrollWidth > document.documentElement.clientWidth",
      );
      expect(
        hasHorizontalOverflow,
        `${module.path} overflows at ${viewport.width}px`,
      ).toBe(false);
    }
  }

  await page.goto("/admin/categories");
  await page.getByRole("button", { name: "Choose from Photo Library" }).click();
  await expect(
    page.getByText("Your Photo Library is empty. Upload an image to get started."),
  ).toBeVisible();
});

test("admin can create, edit, refresh, and safely delete an isolated collection", async ({
  page,
  seededAdmin,
}) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill(seededAdmin.email);
  await page.getByLabel("Password").fill(seededAdmin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:9998/admin");
  await page.goto("/admin/categories");

  const initialName = `QA Admin ${seededAdmin.suffix}`;
  const updatedName = `${initialName} Updated`;
  await page.getByLabel("Collection name").fill(initialName);
  await page.getByRole("button", { name: "Add collection" }).click();
  await expect(page.getByText(initialName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Edit ${initialName}` }).click();
  await page.getByLabel("Collection name").fill(updatedName);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(updatedName, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(updatedName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Delete ${updatedName}` }).click();
  await expect(
    page.getByRole("heading", { name: "Delete Collection" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(updatedName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Delete ${updatedName}` }).click();
  await page.getByRole("button", { name: "Delete Collection" }).click();
  await expect(page.getByText(updatedName, { exact: true })).not.toBeVisible();
});
