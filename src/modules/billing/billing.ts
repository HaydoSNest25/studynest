// The name, ABN and address someone wants printed on their invoices and receipts
// (D-062). Optional for everyone; hosts running a business and organisations use it.
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";

type Db = Pick<Database, "select">;
import { auditLog, billingDetails } from "@/db/schema";
import { isValidAbn, normaliseAbn } from "@/lib/abn";

export type BillingDetails = { legalName: string | null; abn: string | null; address: string | null };

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v);

export const billingSchema = z.object({
  legalName: z.preprocess(blankToNull, z.string().min(2, "Enter at least 2 characters.").max(120).nullable()),
  abn: z.preprocess(
    blankToNull,
    z
      .string()
      .refine((v) => normaliseAbn(v) !== null, "An ABN has 11 digits.")
      .refine(isValidAbn, "That ABN doesn't pass the ATO check. Check it on ABN Lookup.")
      .transform((v) => normaliseAbn(v)!)
      .nullable(),
  ),
  address: z.preprocess(blankToNull, z.string().min(5, "Enter a full address.").max(200).nullable()),
});

export async function getBillingDetails(db: Db, userId: string): Promise<BillingDetails> {
  const [row] = await db.select().from(billingDetails).where(eq(billingDetails.userId, userId));
  return { legalName: row?.legalName ?? null, abn: row?.abn ?? null, address: row?.address ?? null };
}

export async function saveBillingDetails(db: Database, userId: string, input: z.input<typeof billingSchema>) {
  const data = billingSchema.parse(input);
  await db.transaction(async (tx) => {
    await tx
      .insert(billingDetails)
      .values({ userId, ...data })
      .onConflictDoUpdate({ target: billingDetails.userId, set: { ...data, updatedAt: new Date() } });
    await tx.insert(auditLog).values({ actorUserId: userId, action: "billing.details_saved", entityType: "user", entityId: userId, details: { abn: Boolean(data.abn) } });
  });
  return data;
}
