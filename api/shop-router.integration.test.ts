import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { User } from "@db/schema";

vi.mock("./push", () => ({
  sendNewOrderPush: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./order-email", () => ({
  sendOrderStatusEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./lib/r2", () => ({
  deleteImage: vi.fn().mockResolvedValue(undefined),
  getPrivateImage: vi.fn(async () => ({
    body: new Uint8Array([1, 2, 3]),
    contentType: "image/jpeg",
  })),
  getPrivateImageUrl: vi.fn(async (key: string) => `https://qa.invalid/${key}`),
  uploadPrivateImage: vi.fn().mockResolvedValue(undefined),
}));

import { appRouter } from "./router";
import { getDb } from "./queries/connection";
import {
  categories,
  customers,
  adminPushSubscriptions,
  customGalleryImages,
  customOrderRequests,
  orderItems,
  orders,
  photoLibrary,
  productAddOnGroups,
  productAddOnOptions,
  products,
  reviews,
  siteSettings,
} from "@db/schema";

const testDatabaseUrl = process.env.CROCHIC_TEST_DATABASE_URL;

function assertIsolatedDatabase(urlValue: string) {
  const url = new URL(urlValue);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    database !== "crochic_qa_test" ||
    process.env.NODE_ENV === "production"
  ) {
    throw new Error(
      "Integration tests require the local crochic_qa_test database.",
    );
  }
}

if (testDatabaseUrl) assertIsolatedDatabase(testDatabaseUrl);

const databaseDescribe = testDatabaseUrl ? describe : describe.skip;
const cleanupEmails = new Set<string>();
const createdOrderIds = new Set<number>();
const createdProductIds = new Set<number>();
const createdCategoryIds = new Set<number>();
const createdRequestIds = new Set<number>();
const createdReviewIds = new Set<number>();
const createdGalleryIds = new Set<number>();
const createdPhotoIds = new Set<number>();
const createdSettingsKeys = new Set<string>();
const createdPushEndpoints = new Set<string>();
let db: ReturnType<typeof getDb> | undefined;
let categoryId: number;
let productId: number;
let groupId: number;
let firstOptionId: number;
let secondOptionId: number;
let customerId: number;
let canonicalEmail: string;
let legacyEmail: string;

function caller(user?: User, authMethod?: string) {
  return appRouter.createCaller({
    req: new Request("http://localhost/api/trpc"),
    resHeaders: new Headers(),
    user,
    authMethod,
  });
}

function sessionUser(email: string, role: "user" | "admin" = "user"): User {
  return {
    id: 1,
    unionId: email,
    name: "QA Customer",
    email,
    avatar: null,
    passwordHash: null,
    role,
    sessionVersion: 0,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    lastSignInAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

function customerDetails(email: string) {
  return {
    name: "QA Checkout Customer",
    email,
    phone: "555-0101",
    address: "100 Test Street",
    city: "Test City",
    country: "Test Country",
  };
}

function checkoutItems(
  quantity: number,
  optionId?: number,
) {
  return [
    {
      productId,
      quantity,
      selections:
        optionId === undefined ? [] : [{ groupId, optionId }],
    },
  ];
}

databaseDescribe("isolated MySQL checkout and order lifecycle", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl!;
    db = getDb();

    const suffix = randomUUID();
    canonicalEmail = `qa-${suffix}@example.test`;
    legacyEmail = `  ${canonicalEmail.toUpperCase()} `;
    cleanupEmails.add(canonicalEmail);
    cleanupEmails.add(legacyEmail);

    const [category] = await db
      .insert(categories)
      .values({
        name: `QA Category ${suffix}`,
        slug: `qa-category-${suffix}`,
      })
      .$returningId();
    categoryId = category.id;
    createdCategoryIds.add(categoryId);

    const [product] = await db
      .insert(products)
      .values({
        name: `QA Product ${suffix}`,
        slug: `qa-product-${suffix}`,
        sku: `QA-${suffix}`,
        categoryId,
        price: "12.00",
        salePrice: "10.00",
        stock: 5,
      })
      .$returningId();
    productId = product.id;
    createdProductIds.add(productId);

    const [group] = await db
      .insert(productAddOnGroups)
      .values({
        productId,
        name: "Test finish",
        selectionType: "multiple",
        required: false,
        minSelections: 0,
        maxSelections: 2,
      })
      .$returningId();
    groupId = group.id;

    const [firstOption] = await db
      .insert(productAddOnOptions)
      .values({
        groupId,
        name: "Pearl finish",
        additionalPrice: "2.50",
      })
      .$returningId();
    firstOptionId = firstOption.id;

    const [secondOption] = await db
      .insert(productAddOnOptions)
      .values({
        groupId,
        name: "Rose finish",
        additionalPrice: "3.00",
      })
      .$returningId();
    secondOptionId = secondOption.id;

    const [customer] = await db
      .insert(customers)
      .values({
        ...customerDetails(legacyEmail),
      })
      .$returningId();
    customerId = customer.id;
  });

  afterAll(async () => {
    if (!db) return;

    if (createdReviewIds.size > 0) {
      await db
        .delete(reviews)
        .where(inArray(reviews.id, [...createdReviewIds]));
    }
    if (createdRequestIds.size > 0) {
      await db
        .delete(customOrderRequests)
        .where(inArray(customOrderRequests.id, [...createdRequestIds]));
    }
    if (createdGalleryIds.size > 0) {
      await db
        .delete(customGalleryImages)
        .where(inArray(customGalleryImages.id, [...createdGalleryIds]));
    }
    if (createdPhotoIds.size > 0) {
      await db
        .delete(photoLibrary)
        .where(inArray(photoLibrary.id, [...createdPhotoIds]));
    }
    if (createdSettingsKeys.size > 0) {
      await db
        .delete(siteSettings)
        .where(inArray(siteSettings.key, [...createdSettingsKeys]));
    }
    if (createdPushEndpoints.size > 0) {
      await db
        .delete(adminPushSubscriptions)
        .where(
          inArray(adminPushSubscriptions.endpoint, [...createdPushEndpoints]),
        );
    }

    const testCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(inArray(customers.email, [...cleanupEmails]));
    const customerIds = testCustomers.map((customer) => customer.id);

    if (customerIds.length > 0) {
      const customerOrders = await db
        .select({ id: orders.id })
        .from(orders)
        .where(inArray(orders.customerId, customerIds));
      const orderIds = customerOrders.map((order) => order.id);
      if (orderIds.length > 0) {
        await db.delete(orders).where(inArray(orders.id, orderIds));
      }
      await db
        .delete(customers)
        .where(inArray(customers.id, customerIds));
    }

    const productIds = new Set(createdProductIds);
    if (productId) productIds.add(productId);
    if (productIds.size > 0) {
      await db.delete(products).where(inArray(products.id, [...productIds]));
    }
    const categoryIds = new Set(createdCategoryIds);
    if (categoryId) categoryIds.add(categoryId);
    if (categoryIds.size > 0) {
      await db
        .delete(categories)
        .where(inArray(categories.id, [...categoryIds]));
    }

    await db.$client.end();
  });

  it("creates a COD order with trusted prices, snapshots, stock, and normalized ownership", async () => {
    const response = await caller().shop.checkout({
      customer: customerDetails(`  ${canonicalEmail.toUpperCase()} `),
      items: [
        {
          productId,
          quantity: 1,
          selections: [{ groupId, optionId: firstOptionId }],
        },
        {
          productId,
          quantity: 1,
          selections: [{ groupId, optionId: secondOptionId }],
        },
      ],
    });
    createdOrderIds.add(response.orderId);

    expect(response).toMatchObject({
      success: true,
      total: 25.5,
      deliveryEnabled: false,
    });

    const savedOrder = await db!.query.orders.findFirst({
      where: eq(orders.id, response.orderId),
      with: {
        customer: true,
        items: {
          with: { addOnSelections: true },
        },
      },
    });
    expect(savedOrder).toBeDefined();
    expect(savedOrder?.customerId).toBe(customerId);
    expect(savedOrder?.customer.email.trim().toLowerCase()).toBe(
      canonicalEmail,
    );
    expect(savedOrder).toMatchObject({
      subtotal: "25.50",
      deliveryFee: "0.00",
      total: "25.50",
      paymentMethod: "cod",
      status: "pending",
    });
    expect(
      savedOrder?.items
        .map((item) => ({
          baseUnitPrice: Number(item.baseUnitPrice),
          unitPrice: Number(item.unitPrice),
          lineTotal: Number(item.lineTotal),
          quantity: item.quantity,
          optionName: item.addOnSelections[0]?.optionName,
          optionPrice: Number(item.addOnSelections[0]?.optionPrice),
        }))
        .sort((a, b) => a.unitPrice - b.unitPrice),
    ).toEqual([
      {
        baseUnitPrice: 10,
        unitPrice: 12.5,
        lineTotal: 12.5,
        quantity: 1,
        optionName: "Pearl finish",
        optionPrice: 2.5,
      },
      {
        baseUnitPrice: 10,
        unitPrice: 13,
        lineTotal: 13,
        quantity: 1,
        optionName: "Rose finish",
        optionPrice: 3,
      },
    ]);

    const savedProduct = await db!.query.products.findFirst({
      where: eq(products.id, productId),
    });
    expect(savedProduct?.stock).toBe(3);

    const ownOrders = await caller(
      sessionUser(` ${canonicalEmail.toUpperCase()} `),
      "email_otp",
    ).shop.myOrders();
    expect(ownOrders.some((order) => order.id === response.orderId)).toBe(true);

    const otherOrders = await caller(
      sessionUser("another-customer@example.test"),
      "email_otp",
    ).shop.myOrders();
    expect(otherOrders).toEqual([]);
  });

  it("rejects aggregate quantity above stock for differently configured cart lines", async () => {
    await db!.update(products).set({ stock: 3 }).where(eq(products.id, productId));
    const email = `qa-overstock-${randomUUID()}@example.test`;
    cleanupEmails.add(email);

    await expect(
      caller().shop.checkout({
        customer: customerDetails(email),
        items: [
          {
            productId,
            quantity: 2,
            selections: [{ groupId, optionId: firstOptionId }],
          },
          {
            productId,
            quantity: 2,
            selections: [{ groupId, optionId: secondOptionId }],
          },
        ],
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: `"${await productName()}" has only 3 left in stock.`,
    });

    const stockAfter = await db!.query.products.findFirst({
      where: eq(products.id, productId),
      columns: { stock: true },
    });
    expect(stockAfter?.stock).toBe(3);
    expect(
      await db!.query.customers.findFirst({
        where: eq(customers.email, email),
      }),
    ).toBeUndefined();
  });

  it("does not oversell when two checkouts compete for stock", async () => {
    await db!.update(products).set({ stock: 5 }).where(eq(products.id, productId));
    const emails = [
      `qa-concurrent-a-${randomUUID()}@example.test`,
      `qa-concurrent-b-${randomUUID()}@example.test`,
    ];
    emails.forEach((email) => cleanupEmails.add(email));

    const outcomes = await (async () => {
      let orderNumberTick = 0;
      const nowSpy = vi
        .spyOn(Date, "now")
        .mockImplementation(() => 1_800_000_000_000 + orderNumberTick++);
      try {
        return await Promise.allSettled(
          emails.map((email) =>
            caller().shop.checkout({
              customer: customerDetails(email),
              items: checkoutItems(4),
            }),
          ),
        );
      } finally {
        nowSpy.mockRestore();
      }
    })();

    const completed = outcomes.filter(
      (outcome) => outcome.status === "fulfilled",
    );
    expect(completed).toHaveLength(1);
    if (completed[0]?.status !== "fulfilled") {
      throw new Error("Expected one checkout to complete successfully.");
    }
    createdOrderIds.add(completed[0].value.orderId);

    const storedProduct = await db!.query.products.findFirst({
      where: eq(products.id, productId),
      columns: { stock: true },
    });
    expect(storedProduct?.stock).toBe(1);

    const testCustomers = await db!
      .select({ id: customers.id })
      .from(customers)
      .where(inArray(customers.email, emails));
    expect(testCustomers).toHaveLength(1);

    const savedOrders = await db!
      .select({ id: orders.id })
      .from(orders)
      .where(inArray(orders.customerId, testCustomers.map((row) => row.id)));
    expect(savedOrders).toHaveLength(1);
  });

  it("rolls back the order and customer when inventory persistence fails", async () => {
    await db!.update(products).set({ stock: 5 }).where(eq(products.id, productId));
    const email = `qa-rollback-${randomUUID()}@example.test`;
    cleanupEmails.add(email);
    const connection = await mysql.createConnection(testDatabaseUrl!);
    let triggerCreated = false;

    try {
      await connection.query(
        `CREATE TRIGGER crochic_qa_reject_stock_update BEFORE UPDATE ON products
         FOR EACH ROW
         BEGIN
           IF OLD.id = ${productId} AND NEW.stock < OLD.stock THEN
             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'QA stock update failure';
           END IF;
         END`,
      );
      triggerCreated = true;

      await expect(
        caller().shop.checkout({
          customer: customerDetails(email),
          items: checkoutItems(1),
        }),
      ).rejects.toBeDefined();
    } finally {
      if (triggerCreated) {
        await connection.query(
          "DROP TRIGGER crochic_qa_reject_stock_update",
        );
      }
      await connection.end();
    }

    expect(
      await db!.query.customers.findFirst({
        where: eq(customers.email, email),
      }),
    ).toBeUndefined();
    expect(
      await db!.query.products.findFirst({
        where: eq(products.id, productId),
        columns: { stock: true },
      }),
    ).toMatchObject({ stock: 5 });
  });

  it("limits customer order reads and persists authorized admin status changes", async () => {
    const orderId = [...createdOrderIds][0];
    expect(orderId).toBeDefined();

    await expect(
      caller(sessionUser("customer@example.test"), "email_otp").admin.orders({
        status: "all",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const administrator = caller(
      sessionUser("admin@example.test", "admin"),
      "admin_password",
    );
    const result = await administrator.admin.updateOrderStatus({
      id: orderId,
      status: "confirmed",
      note: "QA status update",
    });
    expect(result).toEqual({ success: true });

    const savedOrder = await db!.query.orders.findFirst({
      where: eq(orders.id, orderId),
      with: { statusHistory: true },
    });
    expect(savedOrder?.status).toBe("confirmed");
    expect(
      savedOrder?.statusHistory.some(
        (entry) =>
          entry.status === "confirmed" && entry.note === "QA status update",
      ),
    ).toBe(true);

    const savedItems = await db!.query.orderItems.findMany({
      where: eq(orderItems.orderId, orderId),
    });
    const customer = caller(
      sessionUser(legacyEmail),
      "email_otp",
    );
    await expect(
      customer.shop.submitReview({
        orderItemId: savedItems[0].id,
        rating: 5,
        review: "Delivered item before delivery.",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await administrator.admin.updateOrderStatus({
      id: orderId,
      status: "delivered",
      note: "QA delivered",
    });
    expect(
      await customer.shop.submitReview({
        orderItemId: savedItems[0].id,
        rating: 5,
        review: "Beautifully made and delivered safely.",
      }),
    ).toEqual({ success: true, updated: false });

    const review = await db!.query.reviews.findFirst({
      where: eq(reviews.orderItemId, savedItems[0].id),
    });
    expect(review).toMatchObject({
      customerId,
      approved: false,
      rating: 5,
    });
    if (!review) throw new Error("Expected customer review to be persisted.");
    createdReviewIds.add(review.id);

    const otherCustomer = caller(
      sessionUser("another-customer@example.test"),
      "email_otp",
    );
    await expect(
      otherCustomer.shop.submitReview({
        orderItemId: savedItems[0].id,
        rating: 5,
        review: "Not this customer's order.",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await administrator.admin.approveReview({ id: review.id });
    expect(
      (await administrator.admin.reviews()).find(
        (entry) => entry.id === review.id,
      )?.approved,
    ).toBe(true);
    await administrator.admin.rejectReview({ id: review.id });
    expect(
      await db!.query.reviews.findFirst({
        where: eq(reviews.id, review.id),
      }),
    ).toBeUndefined();

    const storedCustomer = await db!.query.customers.findFirst({
      where: eq(customers.id, customerId),
    });
    await administrator.admin.updateCustomer({
      id: customerId,
      name: "Updated QA Customer",
      email: storedCustomer!.email,
      phone: "555-0199",
      address: "100 Test Street",
      city: "Test City",
      country: "Test Country",
    });
    expect(
      await db!.query.customers.findFirst({
        where: eq(customers.id, customerId),
        columns: { name: true, phone: true },
      }),
    ).toEqual({ name: "Updated QA Customer", phone: "555-0199" });
    await expect(
      administrator.admin.deleteCustomer({ id: customerId }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("persists admin product, category, and add-on CRUD with validation", async () => {
    const administrator = caller(
      sessionUser("admin@example.test", "admin"),
      "admin_password",
    );
    const customer = caller(
      sessionUser("customer@example.test"),
      "email_otp",
    );
    const suffix = randomUUID();

    await expect(
      customer.admin.saveCategory({ name: `Unauthorized ${suffix}` }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      administrator.admin.saveCategory({ name: "x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      administrator.admin.saveCategory({ name: "a".repeat(121) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const category = await administrator.admin.saveCategory({
      name: `QA Admin Category ${suffix}`,
      description: "Created by isolated admin integration test.",
    });
    createdCategoryIds.add(category.id);

    const productInput = {
      name: `QA Admin Product ${suffix}`,
      sku: `QA-ADMIN-${suffix}`,
      categoryId: category.id,
      description: "Initial product description.",
      price: 9.99,
      salePrice: null,
      stock: 8,
      images: ["/qa-product-image.jpg"],
    };
    await expect(
      administrator.admin.saveProduct({ ...productInput, name: "x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const product = await administrator.admin.saveProduct(productInput);
    createdProductIds.add(product.id);
    const storedCategory = await db!.query.categories.findFirst({
      where: eq(categories.id, category.id),
    });
    expect(
      await customer.shop.products({
        category: storedCategory!.slug,
        search: "' OR 1=1 --",
      }),
    ).toEqual([]);
    expect(
      await administrator.admin.product({ id: product.id }),
    ).toMatchObject({
      id: product.id,
      name: productInput.name,
      price: "9.99",
    });

    await administrator.admin.updateProduct({
      ...productInput,
      id: product.id,
      name: `QA Updated Product ${suffix}`,
      price: 12.5,
      stock: 7,
      images: [],
    });
    expect(
      await db!.query.products.findFirst({
        where: eq(products.id, product.id),
        with: { images: true },
      }),
    ).toMatchObject({
      name: `QA Updated Product ${suffix}`,
      price: "12.50",
      stock: 7,
      images: [],
    });

    await expect(
      administrator.admin.deleteCategory({ id: category.id }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const group = await administrator.admin.createProductAddOnGroup({
      productId: product.id,
      name: "QA option group",
      selectionType: "multiple",
      required: false,
      minSelections: 0,
      maxSelections: 2,
    });
    await expect(
      administrator.admin.createProductAddOnGroup({
        productId: product.id,
        name: "Invalid single group",
        selectionType: "single",
        required: false,
        minSelections: 0,
        maxSelections: 2,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const option = await administrator.admin.createProductAddOnOption({
      groupId: group.id,
      name: "QA option",
      additionalPrice: 1.25,
    });
    expect(
      await administrator.admin.productAddOns({ productId: product.id }),
    ).toMatchObject([
      {
        id: group.id,
        options: [{ id: option.id, additionalPrice: "1.25" }],
      },
    ]);

    await administrator.admin.updateProductAddOnOption({
      id: option.id,
      name: "Updated QA option",
      description: null,
      image: null,
      additionalPrice: 2.5,
      catalogProductId: null,
      active: true,
      sortOrder: 0,
    });
    expect(
      (await administrator.admin.productAddOns({ productId: product.id }))[0]
        .options[0],
    ).toMatchObject({
      name: "Updated QA option",
    });
    expect(
      Number(
        (await administrator.admin.productAddOns({ productId: product.id }))[0]
          .options[0].additionalPrice,
      ),
    ).toBe(2.5);

    await administrator.admin.deleteProductAddOnOption({ id: option.id });
    await administrator.admin.deleteProductAddOnGroup({ id: group.id });
    expect(
      await administrator.admin.deleteProduct({ id: product.id }),
    ).toEqual({ success: true, archived: false });
    createdProductIds.delete(product.id);
    expect(
      await administrator.admin.deleteCategory({ id: category.id }),
    ).toEqual({ success: true });
    createdCategoryIds.delete(category.id);
  });

  it("reviews and checks out custom requests using the authenticated customer's identity", async () => {
    const administrator = caller(
      sessionUser("admin@example.test", "admin"),
      "admin_password",
    );
    const customer = caller(sessionUser(legacyEmail), "email_otp");
    const photoKey = `custom-requests/users/1/${randomUUID()}.jpg`;
    const otherEmail = `qa-other-${randomUUID()}@example.test`;
    cleanupEmails.add(otherEmail);
    const [otherCustomer] = await db!
      .insert(customers)
      .values(customerDetails(otherEmail))
      .$returningId();
    const [otherRequest] = await db!
      .insert(customOrderRequests)
      .values({
        customerId: otherCustomer.id,
        description: "Another customer's accepted custom request.",
        photoKey: `custom-requests/users/2/${randomUUID()}.jpg`,
        status: "accepted",
        quotedPrice: "5.00",
      })
      .$returningId();
    createdRequestIds.add(otherRequest.id);

    await expect(
      customer.shop.checkoutCustomRequest({
        requestId: otherRequest.id,
        customer: customerDetails(canonicalEmail),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      customer.customRequest.submit({
        description: "A custom crochet design with an invalid image path.",
        photoKey: `custom-requests/users/2/${randomUUID()}.jpg`,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const submitted = await customer.customRequest.submit({
      description: "A custom crochet design with a bright blue flower.",
      preferredColor: "Blue",
      preferredSize: "Medium",
      quantity: 2,
      photoKey,
    });
    createdRequestIds.add(submitted.id);

    expect(
      await customer.customRequest.myRequests(),
    ).toMatchObject([
      {
        id: submitted.id,
        customerId,
        photoUrl: `https://qa.invalid/${photoKey}`,
      },
    ]);
    expect(
      (await customer.customRequest.myRequests()).some(
        (request) => request.id === otherRequest.id,
      ),
    ).toBe(false);
    expect(
      (await administrator.admin.customRequests()).find(
        (request) => request.id === submitted.id,
      )?.customer?.id,
    ).toBe(customerId);

    await expect(
      administrator.admin.reviewCustomRequest({
        id: submitted.id,
        status: "accepted",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await administrator.admin.reviewCustomRequest({
      id: submitted.id,
      status: "accepted",
      quotedPrice: 7.25,
      estimatedDays: 14,
      adminNotes: "Ready for customer checkout.",
    });

    const request = await db!.query.customOrderRequests.findFirst({
      where: eq(customOrderRequests.id, submitted.id),
    });
    expect(request).toMatchObject({
      status: "accepted",
      quotedPrice: "7.25",
      estimatedDays: 14,
    });

    const checkout = await customer.shop.checkoutCustomRequest({
      requestId: submitted.id,
      customer: {
        ...customerDetails(` ${canonicalEmail.toUpperCase()} `),
        city: "Test City",
        country: "Test Country",
      },
    });
    createdOrderIds.add(checkout.orderId);
    expect(checkout).toMatchObject({ success: true, total: 14.5 });

    const customOrder = await db!.query.orders.findFirst({
      where: eq(orders.id, checkout.orderId),
      with: { items: true },
    });
    expect(customOrder).toMatchObject({
      subtotal: "14.50",
      total: "14.50",
      paymentMethod: "cod",
    });
    expect(
      customOrder?.items.map((item) => ({
        productId: item.productId,
        customOrderRequestId: item.customOrderRequestId,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        lineTotal: Number(item.lineTotal),
      })),
    ).toEqual([
      {
        productId: null,
        customOrderRequestId: submitted.id,
        quantity: 2,
        unitPrice: 7.25,
        lineTotal: 14.5,
      },
    ]);
    expect(
      await db!.query.customOrderRequests.findFirst({
        where: eq(customOrderRequests.id, submitted.id),
      }),
    ).toMatchObject({ status: "ordered", orderId: checkout.orderId });
    await expect(
      customer.shop.checkoutCustomRequest({
        requestId: submitted.id,
        customer: customerDetails(canonicalEmail),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("persists site settings, gallery entries, and photo-library reads", async () => {
    const administrator = caller(
      sessionUser("admin@example.test", "admin"),
      "admin_password",
    );
    const customer = caller(
      sessionUser("customer@example.test"),
      "email_otp",
    );
    const settingKey = `qa-${randomUUID()}`;
    createdSettingsKeys.add(settingKey);
    const endpoint = `https://push.example.test/${randomUUID()}`;
    createdPushEndpoints.add(endpoint);

    await expect(
      customer.admin.saveSettings({ [settingKey]: "unauthorized" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await administrator.admin.saveSettings({ [settingKey]: "before" });
    expect((await administrator.admin.settings())[settingKey]).toBe("before");
    await administrator.admin.saveSettings({ [settingKey]: "after" });
    expect((await administrator.admin.settings())[settingKey]).toBe("after");

    await administrator.admin.registerPushSubscription({
      endpoint,
      keys: { p256dh: "qa-public-key", auth: "qa-auth-secret" },
      deviceName: "QA browser",
    });
    expect(
      await db!.query.adminPushSubscriptions.findFirst({
        where: eq(adminPushSubscriptions.endpoint, endpoint),
      }),
    ).toMatchObject({
      p256dh: "qa-public-key",
      auth: "qa-auth-secret",
      deviceName: "QA browser",
    });
    await administrator.admin.registerPushSubscription({
      endpoint,
      keys: { p256dh: "updated-public-key", auth: "updated-auth-secret" },
      deviceName: "Updated QA browser",
    });
    expect(
      await db!.query.adminPushSubscriptions.findFirst({
        where: eq(adminPushSubscriptions.endpoint, endpoint),
      }),
    ).toMatchObject({
      p256dh: "updated-public-key",
      auth: "updated-auth-secret",
      deviceName: "Updated QA browser",
    });
    await administrator.admin.removePushSubscription({ endpoint });
    expect(
      await db!.query.adminPushSubscriptions.findFirst({
        where: eq(adminPushSubscriptions.endpoint, endpoint),
      }),
    ).toBeUndefined();

    const imageKey = `custom-gallery/${randomUUID()}.jpg`;
    const gallery = await administrator.admin.createCustomGalleryImage({
      title: "QA gallery image",
      description: "Initial gallery description.",
      imageKey,
    });
    createdGalleryIds.add(gallery.id);
    await administrator.admin.updateCustomGalleryImage({
      id: gallery.id,
      title: "Updated QA gallery image",
      description: "Updated gallery description.",
    });
    await administrator.admin.setCustomGalleryImagePublished({
      id: gallery.id,
      isPublished: true,
    });
    expect(
      (await administrator.admin.customGalleryImages()).find(
        (image) => image.id === gallery.id,
      ),
    ).toMatchObject({
      title: "Updated QA gallery image",
      description: "Updated gallery description.",
    });
    expect(
      (await caller().customGallery.published()).some(
        (image) => image.id === gallery.id,
      ),
    ).toBe(true);
    expect(
      await administrator.admin.deleteCustomGalleryImage({ id: gallery.id }),
    ).toEqual({ success: true });
    createdGalleryIds.delete(gallery.id);

    const [photo] = await db!
      .insert(photoLibrary)
      .values({
        url: "/api/product-images/qa-photo.jpg",
        storageKey: `qa/${randomUUID()}.jpg`,
        fileName: "qa-photo.jpg",
        alt: "QA photo",
        mimeType: "image/jpeg",
        fileSize: 1024,
      })
      .$returningId();
    createdPhotoIds.add(photo.id);
    expect(
      (await administrator.admin.photoLibrary()).find(
        (entry) => entry.id === photo.id,
      ),
    ).toMatchObject({ fileName: "qa-photo.jpg", fileSize: 1024 });
  });
});

async function productName() {
  const product = await db!.query.products.findFirst({
    where: eq(products.id, productId),
    columns: { name: true },
  });
  return product?.name;
}

