import { randomUUID } from "node:crypto";
import mysql, {
  type Connection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import { expect, test as base } from "@playwright/test";
import { hashPassword } from "../api/password";

type SeededProduct = {
  connection: Connection;
  email: string;
  name: string;
  optionName: string;
  slug: string;
};

function getTestDatabaseUrl() {
  const value = process.env.CROCHIC_TEST_DATABASE_URL;
  if (!value) {
    throw new Error("E2E tests require CROCHIC_TEST_DATABASE_URL.");
  }
  const url = new URL(value);
  if (
    process.env.NODE_ENV === "production" ||
    url.protocol !== "mysql:" ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    decodeURIComponent(url.pathname.slice(1)) !== "crochic_qa_test"
  ) {
    throw new Error("E2E tests require the local crochic_qa_test database.");
  }
  return value;
}

type SeededAdmin = {
  email: string;
  password: string;
  suffix: string;
};

export const test = base.extend<{
  seededProduct: SeededProduct;
  seededAdmin: SeededAdmin;
}>({
  seededProduct: async ({ page }, consume) => {
    void page;
    const connection = await mysql.createConnection(getTestDatabaseUrl());
    const suffix = randomUUID();
    const slug = `qa-e2e-${suffix}`;
    const name = `QA E2E Product ${suffix}`;
    const optionName = "QA E2E Pearl Finish";
    const email = `qa-e2e-${suffix}@example.test`;
    let categoryId: number | undefined;
    let productId: number | undefined;

    try {
      const [category] = await connection.execute<ResultSetHeader>(
        "INSERT INTO categories (name, slug) VALUES (?, ?)",
        [`QA E2E Category ${suffix}`, `qa-e2e-category-${suffix}`],
      );
      categoryId = category.insertId;

      const [product] = await connection.execute<ResultSetHeader>(
        "INSERT INTO products (name, slug, sku, categoryId, price, stock) VALUES (?, ?, ?, ?, ?, ?)",
        [name, slug, `QA-E2E-${suffix}`, categoryId, "11.00", 5],
      );
      productId = product.insertId;
      await connection.execute(
        "INSERT INTO users (unionId, name, email, role) VALUES (?, ?, ?, ?)",
        [email, "QA E2E Customer", email, "user"],
      );

      const [group] = await connection.execute<ResultSetHeader>(
        "INSERT INTO product_add_on_groups (productId, name, selectionType, required, minSelections, maxSelections) VALUES (?, ?, ?, ?, ?, ?)",
        [productId, "QA E2E Finish", "multiple", false, 0, 1],
      );
      await connection.execute(
        "INSERT INTO product_add_on_options (groupId, name, additionalPrice) VALUES (?, ?, ?)",
        [group.insertId, optionName, "3.00"],
      );

      await consume({ connection, email, name, optionName, slug });
    } finally {
      if (categoryId !== undefined) {
        const [customers] = await connection.execute<
          (RowDataPacket & { id: number })[]
        >("SELECT id FROM customers WHERE email = ?", [email]);
        for (const customer of customers) {
          await connection.execute(
            "DELETE FROM orders WHERE customerId = ?",
            [customer.id],
          );
          await connection.execute("DELETE FROM customers WHERE id = ?", [
            customer.id,
          ]);
        }
      }
      await connection.execute("DELETE FROM users WHERE unionId = ?", [email]);
      if (productId !== undefined) {
        await connection.execute("DELETE FROM products WHERE id = ?", [
          productId,
        ]);
      }
      if (categoryId !== undefined) {
        await connection.execute("DELETE FROM categories WHERE id = ?", [
          categoryId,
        ]);
      }
      await connection.end();
    }
  },
  seededAdmin: async ({ page }, consume) => {
    void page;
    const connection = await mysql.createConnection(getTestDatabaseUrl());
    const suffix = randomUUID();
    const email = `qa-admin-${suffix}@example.test`;
    const password = `QA-only-${randomUUID()}-Admin!`;

    try {
      await connection.execute(
        "INSERT INTO users (unionId, name, email, passwordHash, role) VALUES (?, ?, ?, ?, ?)",
        [email, "QA Admin", email, await hashPassword(password), "admin"],
      );
      await consume({ email, password, suffix });
    } finally {
      await connection.execute(
        "DELETE FROM admin_login_attempts WHERE email = ?",
        [email],
      );
      await connection.execute("DELETE FROM users WHERE unionId = ?", [email]);
      await connection.execute(
        "DELETE FROM categories WHERE slug LIKE ?",
        [`qa-admin-${suffix}%`],
      );
      await connection.end();
    }
  },
});

export { expect };
