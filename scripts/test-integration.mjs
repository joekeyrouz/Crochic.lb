import { spawnSync } from "node:child_process";

const databaseUrl = process.env.CROCHIC_TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "Set CROCHIC_TEST_DATABASE_URL to the isolated local crochic_qa_test database.",
  );
}

const url = new URL(databaseUrl);
if (
  url.protocol !== "mysql:" ||
  !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
  decodeURIComponent(url.pathname.slice(1)) !== "crochic_qa_test"
) {
  throw new Error(
    "Integration tests only run against the local crochic_qa_test database.",
  );
}

const environment = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  NODE_ENV: "test",
};

for (const args of [
  ["run", "db:migrate"],
  [
    "run",
    "test",
    "--",
    "api/shop-router.integration.test.ts",
    "api/auth.integration.test.ts",
  ],
]) {
  const result = spawnSync("npm", args, {
    env: environment,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
