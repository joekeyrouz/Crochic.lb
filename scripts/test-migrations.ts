import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "../db/schema";
import { customOrderRequests, orders, users } from "../db/schema";

const baseUrl = process.env.CROCHIC_TEST_DATABASE_URL;
if (!baseUrl || process.env.NODE_ENV === "production") {
  throw new Error(
    "Set CROCHIC_TEST_DATABASE_URL to the isolated local crochic_qa_test database.",
  );
}

const parsedBaseUrl = new URL(baseUrl);
if (
  parsedBaseUrl.protocol !== "mysql:" ||
  !["localhost", "127.0.0.1", "::1"].includes(parsedBaseUrl.hostname) ||
  decodeURIComponent(parsedBaseUrl.pathname.slice(1)) !== "crochic_qa_test"
) {
  throw new Error(
    "Migration tests only run against the local crochic_qa_test database.",
  );
}

const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const freshDatabaseName = `crochic_qa_fresh_${suffix}`;
const upgradeDatabaseName = `crochic_qa_upgrade_${suffix}`;

function urlForDatabase(databaseName: string) {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function migrateDatabase(databaseUrl: string) {
  const result = spawnSync("npm", ["run", "db:migrate"], {
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: "test" },
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, "Drizzle migration command failed.");
}

async function applyHistoricalMigrations(
  connection: mysql.Connection,
  journalEntries: Array<{ tag: string; when: number }>,
) {
  await connection.query(`
    CREATE TABLE __drizzle_migrations (
      id serial PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);

  for (const entry of journalEntries) {
    const sql = await readFile(`db/migrations/${entry.tag}.sql`, "utf8");
    const statements = sql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);

    for (const statement of statements) {
      await connection.query(statement);
    }

    const hash = createHash("sha256").update(sql).digest("hex");
    await connection.execute(
      "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
      [hash, entry.when],
    );
  }
}

const admin = await mysql.createConnection(baseUrl);
try {
  await admin.query(
    `CREATE DATABASE \`${freshDatabaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await admin.query(
    `CREATE DATABASE \`${upgradeDatabaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );

  migrateDatabase(urlForDatabase(freshDatabaseName));

  const journal = JSON.parse(
    await readFile("db/migrations/meta/_journal.json", "utf8"),
  ) as { entries: Array<{ tag: string; when: number }> };
  const freshConnection = await mysql.createConnection(
    urlForDatabase(freshDatabaseName),
  );
  try {
    const [freshTables] = await freshConnection.execute(
      `SELECT COUNT(*) AS count
       FROM information_schema.tables
       WHERE table_schema = DATABASE()
         AND table_name != '__drizzle_migrations'`,
    );
    assert.equal(
      Number((freshTables as Array<{ count: number }>)[0]?.count),
      21,
      "Fresh installation must create all 21 application tables.",
    );
    const [freshMigrations] = await freshConnection.execute(
      "SELECT COUNT(*) AS count FROM __drizzle_migrations",
    );
    assert.equal(
      Number((freshMigrations as Array<{ count: number }>)[0]?.count),
      journal.entries.length,
    );
  } finally {
    await freshConnection.end();
  }

  const upgradeConnection = await mysql.createConnection(
    urlForDatabase(upgradeDatabaseName),
  );
  let upgradeConnectionClosed = false;

  try {
    await applyHistoricalMigrations(upgradeConnection, journal.entries.slice(0, 7));

    const [customerResult] = await upgradeConnection.execute(
      "INSERT INTO customers (name, email) VALUES (?, ?)",
      ["Migration QA Customer", `migration-${suffix}@example.test`],
    );
    const customerId = (customerResult as mysql.ResultSetHeader).insertId;
    const [orderResult] = await upgradeConnection.execute(
      "INSERT INTO orders (orderNumber, customerId, subtotal, total) VALUES (?, ?, ?, ?)",
      [`QA-${suffix}`, customerId, "25.00", "25.00"],
    );
    const orderId = (orderResult as mysql.ResultSetHeader).insertId;

    const legacyStatuses = [
      "pending",
      "reviewing",
      "quoted",
      "accepted",
      "rejected",
      "completed",
    ];
    const requestIds: number[] = [];
    for (const [index, status] of legacyStatuses.entries()) {
      const [requestResult] = await upgradeConnection.execute(
        `INSERT INTO custom_order_requests
          (customerId, description, photoKey, status)
         VALUES (?, ?, ?, ?)`,
        [customerId, `Legacy request ${index + 1}`, `qa/${suffix}/${index}.jpg`, status],
      );
      requestIds.push((requestResult as mysql.ResultSetHeader).insertId);
    }
    const [userResult] = await upgradeConnection.execute(
      "INSERT INTO users (unionId, email) VALUES (?, ?)",
      [`migration-${suffix}`, `migration-user-${suffix}@example.test`],
    );
    const userId = (userResult as mysql.ResultSetHeader).insertId;

    await upgradeConnection.end();
    upgradeConnectionClosed = true;
    migrateDatabase(urlForDatabase(upgradeDatabaseName));

    const upgradedConnection = await mysql.createConnection(
      urlForDatabase(upgradeDatabaseName),
    );
    try {
      const db = drizzle(upgradedConnection, {
        mode: "planetscale",
        schema,
      });
      const existingRequests = await db
        .select({
          id: customOrderRequests.id,
          status: customOrderRequests.status,
        })
        .from(customOrderRequests)
        .where(eq(customOrderRequests.customerId, customerId));
      assert.deepEqual(
        existingRequests.map((request) => request.status).sort(),
        legacyStatuses.slice().sort(),
        "Legacy custom-request statuses must remain intact.",
      );
      assert.equal(existingRequests.length, requestIds.length);

      const oldOrder = await db.query.orders.findFirst({
        where: eq(orders.id, orderId),
      });
      assert.equal(oldOrder?.orderNumber, `QA-${suffix}`);

      const [existingUser] = await db
        .select({ sessionVersion: users.sessionVersion })
        .from(users)
        .where(eq(users.id, userId));
      assert.equal(existingUser?.sessionVersion, 0);

      const [columnRows] = await upgradedConnection.execute(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND table_name = 'custom_order_requests'
           AND column_name = 'orderId'`,
      );
      assert.equal((columnRows as unknown[]).length, 1);

      await db
        .update(customOrderRequests)
        .set({ orderId })
        .where(eq(customOrderRequests.id, requestIds[3]));
      const linkedRequest = await db.query.customOrderRequests.findFirst({
        where: eq(customOrderRequests.id, requestIds[3]),
      });
      assert.equal(linkedRequest?.orderId, orderId);

      await db.delete(orders).where(eq(orders.id, orderId));
      const unlinkedRequest = await db.query.customOrderRequests.findFirst({
        where: eq(customOrderRequests.id, requestIds[3]),
      });
      assert.equal(unlinkedRequest?.orderId, null);

      const [migrationRows] = await upgradedConnection.execute(
        "SELECT COUNT(*) AS count FROM __drizzle_migrations",
      );
      assert.equal(
        Number((migrationRows as Array<{ count: number }>)[0]?.count),
        journal.entries.length,
      );
    } finally {
      await upgradedConnection.end();
    }
  } finally {
    if (!upgradeConnectionClosed) {
      await upgradeConnection.end();
    }
  }

  console.log(
    "Fresh install and historical 0006 upgrade passed; legacy data, statuses, session defaults, and order references were verified.",
  );
} finally {
  await admin.query(`DROP DATABASE IF EXISTS \`${freshDatabaseName}\``);
  await admin.query(`DROP DATABASE IF EXISTS \`${upgradeDatabaseName}\``);
  await admin.end();
}
