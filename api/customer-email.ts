import { sql } from "drizzle-orm";
import { z } from "zod";
import { customers } from "@db/schema";

export const customerEmailSchema = z
  .string()
  .trim()
  .email()
  .transform((email) => email.toLowerCase());

export function customerEmailMatches(email: string) {
  return sql`LOWER(TRIM(${customers.email})) = ${email}`;
}
