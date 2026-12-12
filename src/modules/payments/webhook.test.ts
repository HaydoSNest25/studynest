import { describe, expect, it } from "vitest";
import { signStripePayload, verifyStripeSignature, webhookHint } from "./webhook";

const secret = "whsec_test123";
const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_test_abc", metadata: { rent_charge_id: "42" } } } });
const now = 1_800_000_000_000;
const t = now / 1000;

describe("Stripe webhook signatures", () => {
  it("accepts a fresh, correct signature", () => {
    expect(verifyStripeSignature(body, `t=${t},v1=${signStripePayload(body, secret, t)}`, [secret], now)).toBe(true);
  });
  it("accepts any of several secrets", () => {
    expect(verifyStripeSignature(body, `t=${t},v1=${signStripePayload(body, secret, t)}`, ["whsec_other", secret], now)).toBe(true);
  });
  it("rejects a changed body, wrong secret, old timestamp or missing header", () => {
    const sig = `t=${t},v1=${signStripePayload(body, secret, t)}`;
    expect(verifyStripeSignature(body + " ", sig, [secret], now)).toBe(false);
    expect(verifyStripeSignature(body, sig, ["whsec_nope"], now)).toBe(false);
    expect(verifyStripeSignature(body, sig, [secret], now + 301_000)).toBe(false);
    expect(verifyStripeSignature(body, null, [secret], now)).toBe(false);
    expect(verifyStripeSignature(body, sig, [], now)).toBe(false);
  });
});

describe("webhook hints", () => {
  it("finds the rent charge or featured order", () => {
    expect(webhookHint(JSON.parse(body))).toEqual({ kind: "rent", chargeId: 42, sessionId: "cs_test_abc" });
    expect(webhookHint({ type: "checkout.session.completed", data: { object: { id: "cs_test_x", metadata: { feature_id: "7" } } } })).toEqual({ kind: "feature", featureId: 7, sessionId: "cs_test_x" });
  });
  it("ignores other events and junk", () => {
    expect(webhookHint({ type: "payment_intent.created" })).toEqual({ kind: "ignore" });
    expect(webhookHint({ type: "checkout.session.completed", data: { object: { id: "bad", metadata: { rent_charge_id: "1" } } } })).toEqual({ kind: "ignore" });
    expect(webhookHint(null)).toEqual({ kind: "ignore" });
  });
});

describe("fee invoice hints", () => {
  it("finds the fee invoice", () => {
    expect(webhookHint({ type: "checkout.session.completed", data: { object: { id: "cs_test_y", metadata: { fee_invoice_id: "3" } } } })).toEqual({ kind: "invoice", invoiceId: 3, sessionId: "cs_test_y" });
  });
});
