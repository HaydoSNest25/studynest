import { describe, expect, it } from "vitest";
import { rentCheckout } from "./checkout";
import { chargeState, paymentTerms, planFor, schedule } from "./bookings";

describe("payment plans", () => {
  it("stays of 13 weeks or less are paid up front", () => {
    expect(planFor(13)).toBe("upfront");
    expect(planFor(14)).toBe("weekly");
    expect(paymentTerms(4, 20000)).toContain("$800.00 is paid in one payment");
    expect(paymentTerms(20, 20000)).toContain("each week in advance");
  });

  it("an upfront stay is one amount due on the booking day", () => {
    expect(schedule({ startsOn: "2027-03-01", weeks: 6, weeklyRentCents: 25000, bookedOn: "2027-02-01" })).toEqual([
      { seq: 1, periodFrom: "2027-03-01", periodTo: "2027-04-12", weeks: 6, dueOn: "2027-02-01", amountCents: 150000 },
    ]);
  });

  it("a weekly stay has one amount a week; the first is due on booking, the rest when their week starts", () => {
    const rows = schedule({ startsOn: "2027-03-01", weeks: 20, weeklyRentCents: 25000, bookedOn: "2027-02-01" });
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatchObject({ seq: 1, dueOn: "2027-02-01", periodFrom: "2027-03-01", periodTo: "2027-03-08" });
    expect(rows[1]).toMatchObject({ seq: 2, dueOn: "2027-03-08" });
    expect(rows[19]).toMatchObject({ periodTo: "2027-07-19" });
    expect(rows.reduce((n, r) => n + r.amountCents, 0)).toBe(500000);
  });

  it("labels each amount for today", () => {
    expect(chargeState({ status: "due", dueOn: "2027-01-01" }, "2027-01-02")).toBe("overdue");
    expect(chargeState({ status: "due", dueOn: "2027-01-02" }, "2027-01-02")).toBe("due");
    expect(chargeState({ status: "due", dueOn: "2027-01-09" }, "2027-01-02")).toBe("upcoming");
    expect(chargeState({ status: "paid", dueOn: "2027-01-01" }, "2027-01-02")).toBe("paid");
  });
});

describe("Stripe Checkout for rent", () => {
  it("makes a direct charge on the host's account with StudyNest's fee", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "cs_test_abc", url: "https://checkout.stripe.com/c/pay/cs_test_abc", payment_status: "unpaid", metadata: { rent_charge_id: "7" } }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = await rentCheckout("sk_test_x", fetchImpl).create({ accountId: "acct_1", chargeId: 7, amountCents: 25000, feeCents: 3250, name: "Rent", successUrl: "https://x/s", cancelUrl: "https://x/c", idempotencyKey: "k" });
    expect(s).toMatchObject({ id: "cs_test_abc", paid: false, chargeId: 7 });
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("payment_intent_data[application_fee_amount]")).toBe("3250");
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("25000");
    expect((calls[0]!.init.headers as Record<string, string>)["Stripe-Account"]).toBe("acct_1");
  });

  it("reads a paid session with its fee", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ id: "cs_test_abc", payment_status: "paid", currency: "aud", amount_total: 25000, payment_intent: { id: "pi_123", application_fee_amount: 3250 }, metadata: { rent_charge_id: "7" } }), { status: 200 })) as unknown as typeof fetch;
    expect(await rentCheckout("sk_test_x", fetchImpl).retrieve("acct_1", "cs_test_abc")).toMatchObject({ paid: true, paymentIntentId: "pi_123", feeCents: 3250, amountCents: 25000, chargeId: 7 });
  });

  it("refuses live keys", () => {
    expect(() => rentCheckout("sk_live_x")).toThrow(/test keys/);
  });
});
