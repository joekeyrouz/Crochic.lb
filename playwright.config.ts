import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";

const testDatabaseUrl = process.env.CROCHIC_TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    "Set CROCHIC_TEST_DATABASE_URL to the isolated local crochic_qa_test database before running E2E tests.",
  );
}

const parsedDatabaseUrl = new URL(testDatabaseUrl);
if (
  process.env.NODE_ENV === "production" ||
  parsedDatabaseUrl.protocol !== "mysql:" ||
  !["localhost", "127.0.0.1", "::1"].includes(parsedDatabaseUrl.hostname) ||
  decodeURIComponent(parsedDatabaseUrl.pathname.slice(1)) !==
    "crochic_qa_test"
) {
  throw new Error(
    "E2E tests only run against the local crochic_qa_test database.",
  );
}

const baseURL = "http://127.0.0.1:9998";
const testSessionSecret =
  process.env.CROCHIC_TEST_SESSION_SECRET ?? randomBytes(32).toString("hex");
process.env.CROCHIC_TEST_SESSION_SECRET = testSessionSecret;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "npm run db:migrate && npm run dev -- --host 127.0.0.1 --port 9998 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      CROCHIC_TEST_DATABASE_URL: testDatabaseUrl,
      CROCHIC_TEST_SESSION_SECRET: testSessionSecret,
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: "test",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
