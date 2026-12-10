// Host payout setup (milestone 10). Approved hosts connect their own Stripe
// account; rent will later be charged on it directly with StudyNest's fee taken
// as an application fee (D-010). TEST MODE ONLY until legal advice is in.
// Every change is written to the audit log.
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, hostPayoutAccounts, hostProfiles } from "@/db/schema";
import type { StripeAccount, StripeConnect } from "./stripe";

export class PayoutError extends Error {}

export type PayoutAccount = typeof hostPayoutAccounts.$inferSelect;
export type PayoutState = "not_started" | "in_progress" | "reviewing" | "action_needed" | "ready";

/** Plain summary of where a host's payout setup is up to. */
export function payoutState(account: PayoutAccount | null | undefined): PayoutState {
  if (!account) return "not_started";
  if (account.chargesEnabled && account.payoutsEnabled) return "ready";
  if (!account.detailsSubmitted) return "in_progress";
  // Details are in: either Stripe wants something more from the host, or it is
  // still checking what they sent (usually minutes; seconds in test mode).
  return account.requirementsDue > 0 ? "action_needed" : "reviewing";
}

export async function getPayoutAccount(db: Database, userId: string): Promise<PayoutAccount | null> {
  const [row] = await db.select().from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, userId));
  return row ?? null;
}

function refuseLive(account: StripeAccount) {
  if (account.livemode) throw new PayoutError("Live Stripe accounts are not allowed yet.");
}

/**
 * Creates the host's Stripe account the first time (only once they are approved),
 * or returns the one they already have.
 */
export async function startPayoutSetup(db: Database, stripe: StripeConnect, host: { userId: string; email: string }) {
  const existing = await getPayoutAccount(db, host.userId);
  if (existing) return existing;
  const [profile] = await db
    .select({ status: hostProfiles.status })
    .from(hostProfiles)
    .where(eq(hostProfiles.userId, host.userId));
  if (profile?.status !== "approved") throw new PayoutError("Payout setup opens once your hosting is approved.");

  const account = await stripe.createAccount({ email: host.email, userId: host.userId });
  refuseLive(account);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(hostPayoutAccounts)
      .values({
        userId: host.userId,
        stripeAccountId: account.id,
        livemode: false,
        detailsSubmitted: account.detailsSubmitted,
        chargesEnabled: account.chargesEnabled,
        payoutsEnabled: account.payoutsEnabled,
        requirementsDue: account.requirementsDue,
        statusCheckedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      // Another request got there first (Stripe's idempotency key returned the same account).
      const [current] = await tx.select().from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, host.userId));
      return current;
    }
    await tx.insert(auditLog).values({
      actorUserId: host.userId,
      action: "host.payouts_started",
      entityType: "host",
      entityId: host.userId,
      details: { stripeAccountId: account.id, testMode: true },
    });
    return row;
  });
}

/** Asks Stripe where the host's account is up to and saves the answer. */
export async function refreshPayoutStatus(db: Database, stripe: StripeConnect, userId: string, actorUserId = userId) {
  const current = await getPayoutAccount(db, userId);
  if (!current) return null;
  const account = await stripe.retrieveAccount(current.stripeAccountId);
  refuseLive(account);
  if (account.id !== current.stripeAccountId) throw new PayoutError("Stripe returned a different account.");
  const before = payoutState(current);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(hostPayoutAccounts)
      .set({
        detailsSubmitted: account.detailsSubmitted,
        chargesEnabled: account.chargesEnabled,
        payoutsEnabled: account.payoutsEnabled,
        requirementsDue: account.requirementsDue,
        statusCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(hostPayoutAccounts.userId, userId), eq(hostPayoutAccounts.stripeAccountId, current.stripeAccountId)))
      .returning();
    const after = payoutState(row);
    if (after !== before) {
      await tx.insert(auditLog).values({
        actorUserId,
        action: after === "ready" ? "host.payouts_ready" : "host.payouts_status_changed",
        entityType: "host",
        entityId: userId,
        details: { from: before, to: after, requirementsDue: account.requirementsDue },
      });
    }
    return row;
  });
}
