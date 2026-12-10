import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostPayoutAccounts, hostProfiles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { getPayoutAccount, PayoutError, payoutState, refreshPayoutStatus, startPayoutSetup } from "./payouts";
import type { StripeAccount, StripeConnect } from "./stripe";

let db: Database;
let close: () => Promise<void>;

function fakeStripe(account: Partial<StripeAccount> = {}) {
  const state: StripeAccount = {
    id: "acct_TEST1",
    livemode: false,
    detailsSubmitted: false,
    chargesEnabled: false,
    payoutsEnabled: false,
    requirementsDue: 5,
    ...account,
  };
  const client = {
    state,
    createAccount: vi.fn(async () => ({ ...state })),
    retrieveAccount: vi.fn(async () => ({ ...state })),
    createOnboardingLink: vi.fn(async () => "https://connect.stripe.com/setup/s/x"),
    listPayouts: vi.fn(async () => []),
    retrieveBalance: vi.fn(async () => ({ availableCents: 0, pendingCents: 0 })),
  };
  return client satisfies StripeConnect;
}

const actions = async (id: string) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, id))).map((r) => r.a);

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["approved1", "draft1", "approved2"]) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  }
  await db.insert(hostProfiles).values([
    { userId: "approved1", status: "approved" },
    { userId: "draft1", status: "submitted" },
    { userId: "approved2", status: "approved" },
  ]);
});
afterAll(async () => close());

describe("host payout setup", () => {
  it("is only open to approved hosts", async () => {
    const stripe = fakeStripe();
    await expect(startPayoutSetup(db, stripe, { userId: "draft1", email: "d@example.com" })).rejects.toThrow(PayoutError);
    expect(stripe.createAccount).not.toHaveBeenCalled();
    expect(payoutState(await getPayoutAccount(db, "draft1"))).toBe("not_started");
  });

  it("creates one Stripe account per host and reuses it", async () => {
    const stripe = fakeStripe();
    const first = await startPayoutSetup(db, stripe, { userId: "approved1", email: "a@example.com" });
    expect(first.stripeAccountId).toBe("acct_TEST1");
    expect(payoutState(first)).toBe("in_progress");
    const again = await startPayoutSetup(db, stripe, { userId: "approved1", email: "a@example.com" });
    expect(again.stripeAccountId).toBe("acct_TEST1");
    expect(stripe.createAccount).toHaveBeenCalledTimes(1);
    expect(await actions("approved1")).toEqual(["host.payouts_started"]);
  });

  it("saves Stripe's status and logs when the host becomes ready", async () => {
    const stripe = fakeStripe({ detailsSubmitted: true, requirementsDue: 1 });
    expect(payoutState(await refreshPayoutStatus(db, stripe, "approved1"))).toBe("action_needed");
    Object.assign(stripe.state, { requirementsDue: 0 });
    expect(payoutState(await refreshPayoutStatus(db, stripe, "approved1"))).toBe("reviewing");
    Object.assign(stripe.state, { chargesEnabled: true, payoutsEnabled: true, requirementsDue: 0 });
    const ready = await refreshPayoutStatus(db, stripe, "approved1");
    expect(payoutState(ready)).toBe("ready");
    expect(ready?.requirementsDue).toBe(0);
    // No change, no new audit entry.
    await refreshPayoutStatus(db, stripe, "approved1");
    expect(await actions("approved1")).toEqual(["host.payouts_started", "host.payouts_status_changed", "host.payouts_status_changed", "host.payouts_ready"]);
  });

  it("refuses live-mode accounts, in code and in the database", async () => {
    const stripe = fakeStripe({ id: "acct_LIVE", livemode: true });
    await expect(startPayoutSetup(db, stripe, { userId: "approved2", email: "b@example.com" })).rejects.toThrow(/Live Stripe/);
    expect(await getPayoutAccount(db, "approved2")).toBeNull();
    await expect(
      db.insert(hostPayoutAccounts).values({ userId: "approved2", stripeAccountId: "acct_X", livemode: true }),
    ).rejects.toThrow();
    await expect(db.execute(sql`insert into host_payout_accounts (user_id, stripe_account_id) values ('approved2', 'not-an-id')`)).rejects.toThrow();
  });

  it("returns nothing to refresh for a host who hasn't started", async () => {
    expect(await refreshPayoutStatus(db, fakeStripe(), "draft1")).toBeNull();
  });
});
