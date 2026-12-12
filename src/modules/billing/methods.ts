// A card or direct debit on file for every host (D-064): StudyNest's fees and charges
// (fee invoices, featured rooms) are charged to it automatically. Stripe holds the
// details; we keep ids, a label like "Visa ending 4242", and when the host agreed.
import { and, eq, isNull, lte, or, isNotNull, lt } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, feeInvoices, hostBillingMethods, listingFeatures } from "@/db/schema";
import { sydneyToday } from "@/modules/ledger/ledger";
import { markFeaturePaid } from "@/modules/featured/featured";
import type { BillingStripe } from "./stripe-billing";
import { isActive } from "./active";

export class BillingMethodError extends Error {}
export type BillingMethod = typeof hostBillingMethods.$inferSelect;

/** The words the host agrees to before adding a method. Shown on the page and kept with the date. */
export const AUTO_CHARGE_CONSENT =
  "I authorise StudyNest Pty Ltd to charge this card or bank account, through Stripe, for StudyNest fees and charges I owe (such as fee invoices and featured rooms) when they fall due. I'll get a receipt for each charge and can change the method at any time.";

export async function getBillingMethod(db: Pick<Database, "select">, userId: string): Promise<BillingMethod | null> {
  const [row] = await db.select().from(hostBillingMethods).where(eq(hostBillingMethods.userId, userId));
  return row ?? null;
}

export { isActive };

/** Opens Stripe's page to add a card or bank account. Returns its address. */
export async function startBillingSetup(db: Database, stripe: BillingStripe, user: { id: string; name: string; email: string }, consent: boolean, baseUrl: string) {
  if (!consent) throw new BillingMethodError("Please tick the box to agree to automatic charges.");
  let m = await getBillingMethod(db, user.id);
  if (!m) {
    const customerId = await stripe.createCustomer({ userId: user.id, name: user.name, email: user.email });
    [m] = await db.insert(hostBillingMethods).values({ userId: user.id, stripeCustomerId: customerId }).onConflictDoNothing().returning();
    m ??= (await getBillingMethod(db, user.id))!;
  }
  const session = await stripe.startSetup({
    customerId: m.stripeCustomerId,
    userId: user.id,
    successUrl: `${baseUrl}/host/payments/method?session={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${baseUrl}/host/payments#billing-method`,
  });
  if (!session.url) throw new BillingMethodError("Stripe didn't return a page. Please try again.");
  await db.update(hostBillingMethods).set({ setupSessionId: session.id, updatedAt: new Date() }).where(eq(hostBillingMethods.userId, user.id));
  return session.url;
}

/** Records the method from a finished Stripe page. Trusts only Stripe. */
export async function finishBillingSetup(db: Database, stripe: BillingStripe, userId: string, sessionId: string, now = new Date()) {
  const m = await getBillingMethod(db, userId);
  if (!m || m.setupSessionId !== sessionId) throw new BillingMethodError("That page doesn't match your account. Please add the method again.");
  const saved = await stripe.finishSetup(sessionId, m.stripeCustomerId);
  if (!saved) return null;
  await db.transaction(async (tx) => {
    await tx
      .update(hostBillingMethods)
      .set({ paymentMethodId: saved.paymentMethodId, type: saved.type, label: saved.label, expires: saved.expires, consentedAt: now, setupSessionId: null, updatedAt: now })
      .where(eq(hostBillingMethods.userId, userId));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "billing.method_saved", entityType: "user", entityId: userId, details: { type: saved.type, consent: AUTO_CHARGE_CONSENT } });
  });
  return saved;
}

// ---- Charging ----

/** Charges one unpaid fee invoice to the host's method. Safe to repeat: Stripe's idempotency key and the status check stop doubles. */
export async function chargeFeeInvoice(db: Database, stripe: BillingStripe, invoiceId: number, now = new Date()) {
  const [inv] = await db.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
  if (!inv || inv.status !== "unpaid") return "skipped" as const;
  if (inv.paymentIntentId) {
    const r = await stripe.chargeStatus(inv.paymentIntentId);
    return settle(db, inv.id, inv.hostId, r, now);
  }
  const m = await getBillingMethod(db, inv.hostId);
  if (!isActive(m, now)) return "no_method" as const;
  const r = await stripe.charge({
    customerId: m!.stripeCustomerId,
    paymentMethodId: m!.paymentMethodId!,
    amountCents: inv.amountCents,
    description: `StudyNest fee invoice ${inv.id}`,
    metadata: { fee_invoice_id: String(inv.id) },
    idempotencyKey: `fee-invoice-auto-${inv.id}-${sydneyToday(now)}`,
  });
  return settle(db, inv.id, inv.hostId, r, now);
}

async function settle(db: Database, invoiceId: number, hostId: string, r: Awaited<ReturnType<BillingStripe["charge"]>>, now: Date) {
  if (r.status === "succeeded") {
    const [done] = await db
      .update(feeInvoices)
      .set({ status: "paid", paidOn: sydneyToday(now), paymentIntentId: r.paymentIntentId })
      .where(and(eq(feeInvoices.id, invoiceId), eq(feeInvoices.status, "unpaid")))
      .returning({ id: feeInvoices.id });
    if (done) await db.insert(auditLog).values({ actorUserId: null, action: "fee_invoice.auto_charged", entityType: "fee_invoice", entityId: String(invoiceId), details: { hostId } });
    return "paid" as const;
  }
  if (r.status === "processing") {
    await db.update(feeInvoices).set({ paymentIntentId: r.paymentIntentId }).where(eq(feeInvoices.id, invoiceId));
    return "processing" as const;
  }
  await db.update(feeInvoices).set({ paymentIntentId: null, autoChargeFailedAt: now }).where(eq(feeInvoices.id, invoiceId));
  await db.insert(auditLog).values({ actorUserId: null, action: "fee_invoice.auto_charge_failed", entityType: "fee_invoice", entityId: String(invoiceId), details: { hostId, reason: r.reason ?? null } });
  return "failed" as const;
}

/** Daily: charges invoices that are due, checks direct debits still clearing, retries failures after 3 days. */
export async function autoChargeDueInvoices(db: Database, stripe: BillingStripe, now = new Date(), limit = 100) {
  const today = sydneyToday(now);
  const retryBefore = new Date(now.getTime() - 3 * 86_400_000);
  const due = await db
    .select({ id: feeInvoices.id })
    .from(feeInvoices)
    .where(
      and(
        eq(feeInvoices.status, "unpaid"),
        or(isNotNull(feeInvoices.paymentIntentId), and(lte(feeInvoices.dueOn, today), or(isNull(feeInvoices.autoChargeFailedAt), lt(feeInvoices.autoChargeFailedAt, retryBefore)))),
      ),
    )
    .limit(limit);
  const outcome = { paid: 0, processing: 0, failed: 0, no_method: 0, skipped: 0 };
  for (const { id } of due) {
    try {
      outcome[await chargeFeeInvoice(db, stripe, id, now)]++;
    } catch (error) {
      outcome.failed++;
      console.warn(`Auto charge skipped invoice ${id}: ${error instanceof Error ? error.message : "error"}`);
    }
  }
  return outcome;
}

/** Pays a featured-room order with the saved card straight away. Direct debit takes days, so it uses the payment page instead. */
export async function payFeatureWithSavedCard(db: Database, stripe: BillingStripe, hostId: string, featureId: number, now = new Date()) {
  const [f] = await db.select().from(listingFeatures).where(eq(listingFeatures.id, featureId));
  if (!f || f.hostId !== hostId) throw new BillingMethodError("That order isn't one of yours.");
  if (f.status === "paid") return f;
  const m = await getBillingMethod(db, hostId);
  if (!isActive(m, now) || m!.type !== "card") return null;
  const r = await stripe.charge({
    customerId: m!.stripeCustomerId,
    paymentMethodId: m!.paymentMethodId!,
    amountCents: f.amountCents,
    description: `StudyNest featured room, order ${f.id}`,
    metadata: { feature_id: String(f.id) },
    idempotencyKey: `feature-saved-${f.id}`,
  });
  if (r.status !== "succeeded") throw new BillingMethodError("Your saved card was declined. Update it, or pay on the next page.");
  return markFeaturePaid(db, f.id, now);
}
