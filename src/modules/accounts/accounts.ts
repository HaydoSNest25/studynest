// Account numbers (D-026): one per person, shared by their student and host sides.
// Staff search and refer to people by number; receipts and invoices carry it.
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { users } from "@/db/schema";

/** "AC-1234567", "ac1234567" or "1234567" become "AC-1234567"; anything else null. */
export function normaliseAccountNumber(input: string): string | null {
  const m = /^\s*(?:AC[-\s]?)?(\d{7})\s*$/i.exec(input);
  return m ? `AC-${m[1]}` : null;
}

export async function accountNumberOf(db: Database, userId: string): Promise<string | null> {
  const [u] = await db.select({ n: users.accountNumber }).from(users).where(eq(users.id, userId));
  return u?.n ?? null;
}
