import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, ledgerEntries, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import {
  changeGstRegistration,
  correctEntry,
  documentTitle,
  financialYearOf,
  getEntryForViewer,
  gstRegistrationSchema,
  hostFinancialYears,
  isGstRegistered,
  LedgerError,
  listHostEntries,
  policeFeeSchema,
  recordPoliceCheckFee,
  refundPoliceCheckFee,
  refundSchema,
  totals,
} from "./ledger";

let db: Database;
let close: () => Promise<void>;
const staff = { id: "staff1", roles: ["staff"] as const };
const admin = { id: "admin1", roles: ["admin"] as const };
const now = new Date("2027-03-01T00:00:00Z");
const fee = (o: Record<string, string> = {}) =>
  policeFeeSchema.parse({ amount: "59.90", occurredOn: "2027-02-01", paymentMethod: "Card", ...o });
const refund = (o: Record<string, string> = {}) => refundSchema.parse({ occurredOn: "2027-02-20", paymentMethod: "Bank transfer", ...o });

async function dbError(p: Promise<unknown>) {
  try {
    await p;
    return "";
  } catch (e) {
    const err = e as { cause?: { message?: string }; message?: string };
    return err.cause?.message ?? err.message ?? "";
  }
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["host1", "host2", "host3", "staff1", "admin1"]) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  }
});
afterAll(async () => close());

describe("form rules", () => {
  it("reads the fee in dollars and refuses nonsense", () => {
    expect(fee().amount).toBe(5990);
    expect(policeFeeSchema.safeParse({ amount: "abc", occurredOn: "2027-02-01", paymentMethod: "Card" }).success).toBe(false);
    expect(policeFeeSchema.safeParse({ amount: "0", occurredOn: "2027-02-01", paymentMethod: "Card" }).success).toBe(false);
    expect(policeFeeSchema.safeParse({ amount: "60", occurredOn: "2027-02-01", paymentMethod: "" }).success).toBe(false);
  });
});

describe("police check fees", () => {
  it("records a fee with a receipt number and no GST while unregistered", async () => {
    const row = await recordPoliceCheckFee(db, staff, "host1", fee(), now);
    expect(row).toMatchObject({ kind: "police_check_fee", amountCents: 5990, gstCents: 0, recordedBy: "staff1" });
    expect(row.documentNumber).toMatch(/^SN-\d{6}$/);
    const [log] = await db.select().from(auditLog).where(eq(auditLog.action, "ledger.police_fee_recorded"));
    expect(log).toMatchObject({ actorUserId: "staff1", entityId: "host1" });
  });

  it("only lets the team record, never on their own account or in the future", async () => {
    await expect(recordPoliceCheckFee(db, { id: "host2", roles: ["host"] }, "host2", fee(), now)).rejects.toThrow(LedgerError);
    await expect(recordPoliceCheckFee(db, staff, "staff1", fee(), now)).rejects.toThrow(/your own/);
    await expect(recordPoliceCheckFee(db, staff, "host2", fee({ occurredOn: "2027-03-05" }), now)).rejects.toThrow(/future/);
    await expect(recordPoliceCheckFee(db, staff, "nobody", fee(), now)).rejects.toThrow(/doesn't exist/);
  });

  it("refunds a fee once, in full, and shows it as refunded", async () => {
    const paid = await recordPoliceCheckFee(db, staff, "host2", fee({ amount: "120" }), now);
    await expect(refundPoliceCheckFee(db, staff, paid.id, refund({ occurredOn: "2027-01-01" }), now)).rejects.toThrow(/before the fee/);
    const back = await refundPoliceCheckFee(db, staff, paid.id, refund(), now);
    expect(back).toMatchObject({ kind: "police_check_refund", amountCents: 12000, refundsEntryId: paid.id });
    await expect(refundPoliceCheckFee(db, staff, paid.id, refund(), now)).rejects.toThrow(/already been refunded/);
    const rows = await listHostEntries(db, "host2");
    expect(rows.map((r) => [r.kind, r.signedCents, r.feeStatus])).toEqual([
      ["police_check_fee", -12000, "refunded"],
      ["police_check_refund", 12000, null],
    ]);
    expect(totals(rows)).toEqual({ received: 12000, paid: 12000, net: 0, gst: 0 });
  });
});

describe("corrections", () => {
  it("cancels a mistaken entry with a new one, once, keeping the original", async () => {
    const wrong = await recordPoliceCheckFee(db, staff, "host3", fee({ amount: "590" }), now);
    const fix = await correctEntry(db, staff, wrong.id, { reason: "Typed 590 instead of 59.00" }, now);
    expect(fix).toMatchObject({ kind: "correction", reversesEntryId: wrong.id, amountCents: 59000, occurredOn: "2027-03-01" });
    expect(fix.description).toContain(wrong.documentNumber);
    await expect(correctEntry(db, staff, wrong.id, { reason: "again please" }, now)).rejects.toThrow(/already been corrected/);
    await expect(correctEntry(db, staff, fix.id, { reason: "undo the undo" }, now)).rejects.toThrow(/can't itself/);
    await expect(refundPoliceCheckFee(db, staff, wrong.id, refund(), now)).rejects.toThrow(/cancelled/);
    const rows = await listHostEntries(db, "host3");
    expect(rows.map((r) => [r.signedCents, r.cancelledBy, r.cancels, r.feeStatus])).toEqual([
      [-59000, fix.documentNumber, null, "cancelled"],
      [59000, null, wrong.documentNumber, null],
    ]);
    expect(totals(rows)).toEqual({ received: 0, paid: 0, net: 0, gst: 0 });
    // Seen alone (e.g. a correction in a later financial year) it still nets off.
    expect(totals(rows.slice(1))).toMatchObject({ received: 59000, net: 59000 });
  });

  it("won't cancel a refunded fee before its refund", async () => {
    const [paid] = (await listHostEntries(db, "host2")).filter((r) => r.kind === "police_check_fee");
    await expect(correctEntry(db, staff, paid!.id, { reason: "wrong host" }, now)).rejects.toThrow(/Correct the refund first/);
  });

  it("can't be edited or deleted, even directly in the database", async () => {
    expect(await dbError(db.execute(sql`UPDATE ledger_entries SET amount_cents = 1`))).toMatch(/append-only/);
    expect(await dbError(db.execute(sql`DELETE FROM ledger_entries`))).toMatch(/append-only/);
    expect(await dbError(db.delete(users).where(eq(users.id, "host1")))).toMatch(/foreign key|violates/);
  });
});

describe("GST registration and documents", () => {
  it("defaults to not registered and names documents honestly", async () => {
    expect(await isGstRegistered(db)).toBe(false);
    expect(documentTitle("police_check_fee", false)).toBe("Receipt");
    expect(documentTitle("police_check_fee", true)).toBe("Tax invoice");
    expect(documentTitle("police_check_refund", false)).toBe("Refund receipt");
    expect(documentTitle("correction", true)).toBe("Adjustment note");
  });

  it("only an admin can register, and GST then applies from that date", async () => {
    const input = gstRegistrationSchema.parse({ registered: "yes", effectiveFrom: "2027-04-01", reason: "Registered, ABN Lookup shows GST from 1 April 2027" });
    const today = new Date("2027-03-01T00:00:00Z");
    await expect(changeGstRegistration(db, staff, input, today)).rejects.toThrow(/admin/);
    await expect(changeGstRegistration(db, admin, { ...input, effectiveFrom: "2027-02-28" }, today)).rejects.toThrow(/past/);
    await changeGstRegistration(db, admin, input, today);
    expect(await isGstRegistered(db, new Date("2027-03-31T12:00:00+10:00"))).toBe(false);
    expect(await isGstRegistered(db, new Date("2027-04-01T12:00:00+10:00"))).toBe(true);
    const later = new Date("2027-05-01T00:00:00Z");
    const before = await recordPoliceCheckFee(db, staff, "host1", fee({ amount: "110", occurredOn: "2027-03-20" }), later);
    const after = await recordPoliceCheckFee(db, staff, "host1", fee({ amount: "110", occurredOn: "2027-04-20" }), later);
    expect(before.gstCents).toBe(0);
    expect(after.gstCents).toBe(1000);
  });
});

describe("reading", () => {
  it("shows an entry only to its host and the team", async () => {
    const [first] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.hostId, "host1")).limit(1);
    expect(await getEntryForViewer(db, first!.id, { id: "host1", roles: ["host"] })).toMatchObject({ host: { name: "host1" }, gstRegistered: false });
    expect(await getEntryForViewer(db, first!.id, { id: "host2", roles: ["host"] })).toBeNull();
    expect(await getEntryForViewer(db, first!.id, staff)).not.toBeNull();
  });

  it("groups by Australian financial year", async () => {
    expect(financialYearOf("2027-06-30")).toMatchObject({ start: 2026, from: "2026-07-01", to: "2027-06-30", label: "2026–27" });
    expect(financialYearOf("2027-07-01").start).toBe(2027);
    expect((await hostFinancialYears(db, "host1", new Date("2027-08-01T00:00:00Z"))).map((y) => y.start)).toEqual([2027, 2026]);
    const fy = financialYearOf("2027-04-20");
    expect((await listHostEntries(db, "host1", fy)).length).toBe(3);
  });
});
