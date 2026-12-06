import { test, expect } from "./fixtures";
import type { RowDataPacket } from "mysql2/promise";
import { Session } from "../contracts/constants";
import { signSessionToken } from "../api/session";

test("customer completes a COD checkout with persisted add-on price snapshots", async ({
  page,
  seededProduct,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  const sessionToken = await signSessionToken({
    unionId: seededProduct.email,
    clientId: "email_otp",
  });
  await page.context().addCookies([
    {
      name: Session.cookieName,
      value: sessionToken,
      url: "http://127.0.0.1:9998",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  await page.goto(`/product/${encodeURIComponent(seededProduct.slug)}`);
  await page.getByRole("button", { name: seededProduct.optionName }).click();
  await page.getByRole("button", { name: "Add to basket" }).click();
  await page.goto("/cart");
  await expect(page.getByText(seededProduct.name)).toBeVisible();
  await expect(page.getByText(seededProduct.optionName)).toBeVisible();
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(page.getByText("$28.00").first()).toBeVisible();
  await page.getByRole("link", { name: "Proceed to checkout" }).click();

  await page.getByLabel("Full name").fill("QA E2E Customer");
  await page.getByLabel("Email").fill(seededProduct.email);
  await page.getByLabel("Phone").fill("555-0123");
  await page.getByLabel("Address").fill("100 E2E Test Street");
  await page.getByLabel("City").fill("Test City");
  await page.getByLabel("Country").fill("Test Country");
  await page
    .getByRole("button", { name: /Place order — cash on delivery/ })
    .click();

  await expect(
    page.getByRole("heading", {
      name: /Your CroChic order is being prepared/,
    }),
  ).toBeVisible();
  expect(pageErrors).toEqual([]);

  const [rows] = await seededProduct.connection.execute<
    (RowDataPacket & {
      subtotal: string;
      orderNumber: string;
      total: string;
      paymentMethod: string;
      productName: string;
      baseUnitPrice: string;
      unitPrice: string;
      quantity: number;
      lineTotal: string;
      optionName: string;
      optionPrice: string;
    })[]
  >(
    `SELECT o.orderNumber, o.subtotal, o.total, o.paymentMethod, i.productName, i.baseUnitPrice,
            i.unitPrice, i.quantity, i.lineTotal, s.optionName, s.optionPrice
     FROM orders o
     JOIN customers c ON c.id = o.customerId
     JOIN order_items i ON i.orderId = o.id
     JOIN order_item_add_on_selections s ON s.orderItemId = i.id
     WHERE c.email = ?`,
    [seededProduct.email],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    subtotal: "28.00",
    total: "28.00",
    paymentMethod: "cod",
    productName: seededProduct.name,
    baseUnitPrice: "11.00",
    unitPrice: "14.00",
    quantity: 2,
    lineTotal: "28.00",
    optionName: seededProduct.optionName,
    optionPrice: "3.00",
  });

  await page.goto("/my-orders");
  await expect(page.getByText(rows[0].orderNumber)).toBeVisible();
  await page.getByRole("button", { name: "Expand details" }).click();
  await expect(page.getByText(seededProduct.name)).toBeVisible();
});

test("product and checkout pages fit mobile, tablet, and desktop viewports", async ({
  page,
  seededProduct,
}) => {
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/product/${encodeURIComponent(seededProduct.slug)}`);
    await expect(
      page.getByRole("heading", { name: seededProduct.name }),
    ).toBeVisible();
    await page.getByRole("button", { name: seededProduct.optionName }).click();
    await page.getByRole("button", { name: "Add to basket" }).click();

    for (const route of ["/cart", "/checkout"]) {
      await page.goto(route);
      await expect(
        page.getByRole("heading", {
          name: route === "/cart" ? "Your basket" : "Checkout",
        }),
      ).toBeVisible();
      const overflowingElements = await page.evaluate<
        Array<{ tag: string; className: string; right: number }>
      >(
        `Array.from(document.querySelectorAll("body *"))
          .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
          .slice(0, 10)
          .map((element) => ({
            tag: element.tagName,
            className: typeof element.className === "string" ? element.className : "",
            right: Math.round(element.getBoundingClientRect().right),
          }))`,
      );
      expect(
        overflowingElements,
        `${viewport.width}px ${route}: ${JSON.stringify(overflowingElements)}`,
      ).toEqual([]);
    }

    await page.goto("/cart");
    await page.evaluate(() => localStorage.removeItem("crochic-cart-v1"));
  }
});
