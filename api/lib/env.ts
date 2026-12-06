import dotenv from "dotenv";
import path from "node:path";

const testDatabaseUrl = process.env.CROCHIC_TEST_DATABASE_URL;
const testSessionSecret = process.env.CROCHIC_TEST_SESSION_SECRET;
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

if (testSessionSecret && !testDatabaseUrl) {
  throw new Error(
    "CROCHIC_TEST_SESSION_SECRET is only allowed with CROCHIC_TEST_DATABASE_URL.",
  );
}

if (testDatabaseUrl) {
  const parsedUrl = new URL(testDatabaseUrl);
  if (
    process.env.NODE_ENV === "production" ||
    parsedUrl.protocol !== "mysql:" ||
    !["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname) ||
    decodeURIComponent(parsedUrl.pathname.slice(1)) !== "crochic_qa_test"
  ) {
    throw new Error(
      "CROCHIC_TEST_DATABASE_URL must target the local crochic_qa_test database outside production.",
    );
  }
  process.env.DATABASE_URL = testDatabaseUrl;
  if (testSessionSecret) {
    if (testSessionSecret.length < 32) {
      throw new Error("CROCHIC_TEST_SESSION_SECRET must be at least 32 characters.");
    }
    process.env.SESSION_SECRET = testSessionSecret;
  }
}

function required(name: string): string {
  const value = process.env[name];
  if (!value && process.env.NODE_ENV === "production") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value ?? "";
}

export const env = {
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get googleClientId() {
    return process.env.GOOGLE_CLIENT_ID ?? "";
  },
  get googleClientSecret() {
    return process.env.GOOGLE_CLIENT_SECRET ?? "";
  },
  get googleRedirectUri() {
    return process.env.GOOGLE_REDIRECT_URI ?? "";
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  get smtpUser() {
    return process.env.SMTP_USER ?? "";
  },
  get smtpPass() {
    return process.env.SMTP_PASS ?? "";
  },
  get vapidPublicKey() {
    return required("VAPID_PUBLIC_KEY");
  },
  get vapidPrivateKey() {
    return required("VAPID_PRIVATE_KEY");
  },
};
