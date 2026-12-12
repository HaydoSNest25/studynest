// The money ledger (milestone 17b): every amount between StudyNest and a host, with
// a receipt for each. Append-only: a wrong entry is cancelled by a "correction",
// never edited. Amounts are integer cents; GST comes from versioned settings and
// is only shown when StudyNest was registered for GST on the day (D-014).
//
// Now: staff record police check fees and refunds. Phase 3 adds rent and the
// management fee from bookings, through the same table and receipts.
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, ledgerEntries, platformSettings, users } from "@/db/schema";
import { gstIncluded, parseAudToCents, type Cents } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { getCommercialSetting } from "@/modules/settings/commercial-settings";

export class LedgerError extends Error {}

export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type LedgerKind = LedgerEntry["kind"];
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Db = Database | Tx;
type Staff = { id: string; roles: readonly Role[] };

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

/** Today's date in Sydney as YYYY-MM-DD (business dates are Australian dates). */
export function sydneyToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
}

/** "+10:00" or "+11:00" depending on daylight saving on that day. */
function sydneyOffset(day: string): string {
  const name = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")!.value; // e.g. "GMT+11:00"
  return name.replace("GMT", "") || "+10:00";
}

/** Midday in Sydney on a date: safely inside that day for "what applied on this date" questions. */
const middayOn = (day: string) => new Date(`${day}T12:00:00${sydneyOffset(day)}`);

// ---- What each kind means to the host ----

/** +1: money the host received. -1: money the host paid StudyNest. 0: a correction (sign of what it cancels). */
const DIRECTION: Record<Exclude<LedgerKind, "correction">, 1 | -1> = {
  rent_received: 1,
  management_fee: -1,
  police_check_fee: -1,
  police_check_refund: 1,
  rent_refunded: -1,
  management_fee_refunded: 1,
};

export const KIND_LABEL: Record<LedgerKind, string> = {
  rent_received: "Rent received",
  management_fee: "StudyNest service fee",
  police_check_fee: "Police check fee",
  police_check_refund: "Police check fee refund",
  correction: "Correction",
  rent_refunded: "Rent refunded to student",
  management_fee_refunded: "StudyNest fee refunded",
};

/** StudyNest's own charges: the things GST can apply to once registered. */
const STUDYNEST_SUPPLIES: LedgerKind[] = ["management_fee", "police_check_fee", "police_check_refund", "management_fee_refunded"];

/** Signed amount from the host's point of view: positive in, negative out. */
export function signedAmount(entry: Pick<LedgerEntry, "kind" | "amountCents">, reversed?: Pick<LedgerEntry, "kind">): Cents {
  if (entry.kind === "correction") {
    if (!reversed || reversed.kind === "correction") throw new LedgerError("A correction must point at the entry it cancels.");
    return -DIRECTION[reversed.kind] * entry.amountCents;
  }
  return DIRECTION[entry.kind] * entry.amountCents;
}

/**
 * The right name for the document. Only a GST-registered business may issue a
 * "tax invoice", so until StudyNest registers these are plain receipts.
 */
export function documentTitle(kind: LedgerKind, gstRegistered: boolean): string {
  if (kind === "rent_received") return "Rent payment record";
  if (kind === "rent_refunded") return "Rent refund record";
  if (kind === "police_check_refund" || kind === "management_fee_refunded") return gstRegistered ? "Adjustment note" : "Refund receipt";
  if (kind === "correction") return gstRegistered ? "Adjustment note" : "Correction notice";
  return gstRegistered ? "Tax invoice" : "Receipt";
}

// ---- GST registration (a versioned platform setting, 0 or 1) ----

/** Whether StudyNest was registered for GST at a moment. No setting yet means not registered. */
export async function isGstRegistered(db: Db, at = new Date()): Promise<boolean> {
  const [row] = await db
    .select({ value: platformSettings.value })
    .from(platformSettings)
    .where(and(eq(platformSettings.key, "gst_registered"), lte(platformSettings.effectiveFrom, at)))
    .orderBy(desc(platformSettings.effectiveFrom))
    .limit(1);
  return row?.value === 1;
}

export const gstRegistrationSchema = z.object({
  registered: z.enum(["yes", "no"], { error: "Choose yes or no." }).transform((v) => v === "yes"),
  effectiveFrom: z.iso.date({ error: "Enter the date your GST registration starts or ends." }),
  reason: z.string().trim().min(5, "Give a short reason for the record, e.g. the ABN Lookup date.").max(500),
});

export async function changeGstRegistration(db: Database, staff: Staff, input: z.infer<typeof gstRegistrationSchema>, now = new Date()) {
  if (!staff.roles.includes("admin")) throw new LedgerError("Only an admin can change GST registration.");
  // Receipts already issued must keep saying what they said, so no backdating.
  if (input.effectiveFrom < sydneyToday(now)) throw new LedgerError("The date can't be in the past: receipts already issued can't change.");
  // Midnight in Sydney (AEST or AEDT) at the start of the given date.
  const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00${sydneyOffset(input.effectiveFrom)}`);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(platformSettings)
      .values({ key: "gst_registered", value: input.registered ? 1 : 0, effectiveFrom, reason: input.reason, createdBy: staff.id })
      .returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: "setting.changed",
      entityType: "platform_setting",
      entityId: String(row!.id),
      details: { key: "gst_registered", value: input.registered, effectiveFrom: input.effectiveFrom },
    });
  });
}

/** GST inside an amount StudyNest charges or refunds on a given date (0 if not registered then). */
async function gstFor(db: Db, kind: LedgerKind, amount: Cents, occurredOn: string): Promise<Cents> {
  if (!STUDYNEST_SUPPLIES.includes(kind)) return 0;
  const at = middayOn(occurredOn);
  if (!(await isGstRegistered(db, at))) return 0;
  return gstIncluded(amount, await getCommercialSetting(db as Database, "gst_rate_bps", at));
}

// ---- Recording (staff) ----

const pastDate = z.iso.date({ error: "Enter the date the money moved." });

export const policeFeeSchema = z.object({
  amount: z
    .string()
    .transform((v, ctx) => {
      const cents = parseAudToCents(v);
      if (cents === null || cents <= 0 || cents > 100_000) {
        ctx.addIssue({ code: "custom", message: "Enter the fee in dollars, e.g. 59.90." });
        return z.NEVER;
      }
      return cents;
    }),
  occurredOn: pastDate,
  paymentMethod: z.string().trim().min(2, "Say how it was paid, e.g. card or bank transfer.").max(60),
  people: z.coerce.number().int().min(1).max(8).default(1),
});

export const refundSchema = z.object({
  occurredOn: pastDate,
  paymentMethod: z.string().trim().min(2, "Say how it was refunded, e.g. added to a payout or bank transfer.").max(60),
});

async function audit(tx: Db, actorUserId: string, action: string, hostId: string, details: Record<string, unknown>) {
  await tx.insert(auditLog).values({ actorUserId, action, entityType: "host", entityId: hostId, details });
}

function guard(staff: Staff, hostId: string, occurredOn: string, now: Date) {
  if (!isStaff(staff.roles)) throw new LedgerError("Only the team can record payments.");
  if (staff.id === hostId) throw new LedgerError("Someone else must record payments on your own account.");
  if (occurredOn > sydneyToday(now)) throw new LedgerError("The date can't be in the future.");
}

/** Records a police check fee the host paid StudyNest (D-012: refunded after their first successful hosting). */
export async function recordPoliceCheckFee(db: Database, staff: Staff, hostId: string, input: z.infer<typeof policeFeeSchema>, now = new Date()) {
  guard(staff, hostId, input.occurredOn, now);
  const [host] = await db.select({ id: users.id }).from(users).where(eq(users.id, hostId));
  if (!host) throw new LedgerError("That host doesn't exist.");
  return db.transaction(async (tx) => {
    const gstCents = await gstFor(tx, "police_check_fee", input.amount, input.occurredOn);
    const [row] = await tx
      .insert(ledgerEntries)
      .values({
        hostId,
        kind: "police_check_fee",
        amountCents: input.amount,
        gstCents,
        description: input.people === 1 ? "National police check (1 person)" : `National police checks (${input.people} people)`,
        occurredOn: input.occurredOn,
        paymentMethod: input.paymentMethod,
        recordedBy: staff.id,
      })
      .returning();
    await audit(tx, staff.id, "ledger.police_fee_recorded", hostId, { entryId: row!.id, amountCents: input.amount });
    return row!;
  });
}

/** Refunds a police check fee in full. A fee can be refunded once, and not after it was corrected. */
export async function refundPoliceCheckFee(db: Database, staff: Staff, feeEntryId: number, input: z.infer<typeof refundSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const [fee] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.id, feeEntryId)).for("update");
    if (!fee || fee.kind !== "police_check_fee") throw new LedgerError("That isn't a police check fee.");
    guard(staff, fee.hostId, input.occurredOn, now);
    if (input.occurredOn < fee.occurredOn) throw new LedgerError("The refund can't be dated before the fee was paid.");
    const status = await feeStatus(tx, fee);
    if (status !== "held") throw new LedgerError(status === "refunded" ? "That fee has already been refunded." : "That fee was cancelled by a correction.");
    const gstCents = await gstFor(tx, "police_check_refund", fee.amountCents, input.occurredOn);
    const [row] = await tx
      .insert(ledgerEntries)
      .values({
        hostId: fee.hostId,
        kind: "police_check_refund",
        amountCents: fee.amountCents,
        gstCents,
        description: `Refund of police check fee ${fee.documentNumber}`,
        occurredOn: input.occurredOn,
        paymentMethod: input.paymentMethod,
        refundsEntryId: fee.id,
        recordedBy: staff.id,
      })
      .returning();
    await audit(tx, staff.id, "ledger.police_fee_refunded", fee.hostId, { entryId: row!.id, feeEntryId: fee.id });
    return row!;
  });
}

export const correctionSchema = z.object({
  reason: z.string().trim().min(5, "Say what was wrong, for the record.").max(150),
});

/** Cancels an entry recorded by mistake, with a new entry. Once only; corrections can't be corrected. */
export async function correctEntry(db: Database, staff: Staff, entryId: number, input: z.infer<typeof correctionSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.id, entryId)).for("update");
    if (!entry) throw new LedgerError("That entry doesn't exist.");
    if (entry.kind === "correction") throw new LedgerError("A correction can't itself be corrected. Record the right entry instead.");
    const today = sydneyToday(now);
    guard(staff, entry.hostId, today, now);
    const [existing] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries).where(eq(ledgerEntries.reversesEntryId, entry.id));
    if (existing) throw new LedgerError("That entry has already been corrected.");
    if (entry.kind === "police_check_fee" && (await feeStatus(tx, entry)) === "refunded") {
      throw new LedgerError("That fee has been refunded. Correct the refund first.");
    }
    const [row] = await tx
      .insert(ledgerEntries)
      .values({
        hostId: entry.hostId,
        kind: "correction",
        amountCents: entry.amountCents,
        gstCents: entry.gstCents,
        description: `Cancels ${entry.documentNumber}: ${input.reason}`.slice(0, 200),
        occurredOn: today,
        reversesEntryId: entry.id,
        recordedBy: staff.id,
      })
      .returning();
    await audit(tx, staff.id, "ledger.corrected", entry.hostId, { entryId: row!.id, cancels: entry.id, reason: input.reason });
    return row!;
  });
}

// ---- Reading ----

export type FeeStatus = "held" | "refunded" | "cancelled";

async function feeStatus(db: Db, fee: LedgerEntry): Promise<FeeStatus> {
  const related = await db
    .select({ id: ledgerEntries.id, kind: ledgerEntries.kind, reverses: ledgerEntries.reversesEntryId, refunds: ledgerEntries.refundsEntryId })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.hostId, fee.hostId));
  return statusFromRows(fee.id, related);
}

function statusFromRows(feeId: number, rows: { id: number; kind: LedgerKind; reverses: number | null; refunds: number | null }[]): FeeStatus {
  const cancelled = new Set(rows.filter((r) => r.reverses !== null).map((r) => r.reverses));
  if (cancelled.has(feeId)) return "cancelled";
  const refund = rows.find((r) => r.refunds === feeId && !cancelled.has(r.id));
  return refund ? "refunded" : "held";
}

export type LedgerRow = LedgerEntry & {
  signedCents: Cents;
  cancelledBy: string | null;
  cancels: string | null;
  feeStatus: FeeStatus | null;
};

/** A host's entries, oldest first, with what each means for them. Optional date range (inclusive). */
export async function listHostEntries(db: Db, hostId: string, range?: { from: string; to: string }): Promise<LedgerRow[]> {
  // Read all of the host's entries so links to entries outside the range still resolve.
  const all = await db.select().from(ledgerEntries).where(eq(ledgerEntries.hostId, hostId)).orderBy(asc(ledgerEntries.occurredOn), asc(ledgerEntries.id));
  const byId = new Map(all.map((e) => [e.id, e]));
  const cancelledBy = new Map(all.filter((e) => e.reversesEntryId !== null).map((e) => [e.reversesEntryId!, e.documentNumber]));
  const slim = all.map((e) => ({ id: e.id, kind: e.kind, reverses: e.reversesEntryId, refunds: e.refundsEntryId }));
  return all
    .filter((e) => !range || (e.occurredOn >= range.from && e.occurredOn <= range.to))
    .map((e) => {
      const reversed = e.reversesEntryId !== null ? byId.get(e.reversesEntryId) : undefined;
      return {
        ...e,
        signedCents: signedAmount(e, reversed),
        cancelledBy: cancelledBy.get(e.id) ?? null,
        cancels: reversed?.documentNumber ?? null,
        feeStatus: e.kind === "police_check_fee" ? statusFromRows(e.id, slim) : null,
      };
    });
}

/** One entry, only for its host or the team. */
export async function getEntryForViewer(db: Db, entryId: number, viewer: { id: string; roles: readonly Role[] }) {
  const [entry] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, entryId));
  if (!entry || (entry.hostId !== viewer.id && !isStaff(viewer.roles))) return null;
  const [host] = await db.select({ name: users.name, email: users.email, accountNumber: users.accountNumber }).from(users).where(eq(users.id, entry.hostId));
  const reversed = entry.reversesEntryId !== null
    ? (await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, entry.reversesEntryId)))[0]
    : undefined;
  const gstRegistered = await isGstRegistered(db, middayOn(entry.occurredOn));
  return { entry, host: host!, reversed: reversed ?? null, gstRegistered, signedCents: signedAmount(entry, reversed) };
}

export type Totals = { received: Cents; paid: Cents; net: Cents; gst: Cents };

/**
 * Money in, money out and GST within a set of rows. A mistake and the correction
 * that cancels it are left out together when both are in the set, so totals show
 * only what really happened; on their own (across years) they net off.
 */
export function totals(rows: Pick<LedgerRow, "id" | "signedCents" | "gstCents" | "kind" | "reversesEntryId">[]): Totals {
  const ids = new Set(rows.map((r) => r.id));
  const pairedAway = new Set<number>();
  for (const r of rows) {
    if (r.reversesEntryId !== null && ids.has(r.reversesEntryId)) {
      pairedAway.add(r.id);
      pairedAway.add(r.reversesEntryId);
    }
  }
  let received = 0;
  let paid = 0;
  let gst = 0;
  for (const r of rows) {
    if (pairedAway.has(r.id)) continue;
    if (r.signedCents >= 0) received += r.signedCents;
    else paid += -r.signedCents;
    // GST in what the host paid StudyNest, less GST in what came back. Rent carries none.
    gst += r.signedCents < 0 ? r.gstCents : -r.gstCents;
  }
  return { received, paid, net: received - paid, gst };
}

// ---- Australian financial years (1 July to 30 June) ----

export type FinancialYear = { start: number; label: string; from: string; to: string };

export function financialYear(start: number): FinancialYear {
  return { start, label: `${start}–${String(start + 1).slice(2)}`, from: `${start}-07-01`, to: `${start + 1}-06-30` };
}

export function financialYearOf(date: string): FinancialYear {
  const [y, m] = date.split("-").map(Number);
  return financialYear(m! >= 7 ? y! : y! - 1);
}

/** Financial years that have entries, plus the current one, newest first. */
export async function hostFinancialYears(db: Db, hostId: string, now = new Date()): Promise<FinancialYear[]> {
  const rows = await db.select({ d: ledgerEntries.occurredOn }).from(ledgerEntries).where(eq(ledgerEntries.hostId, hostId));
  const starts = new Set([financialYearOf(sydneyToday(now)).start, ...rows.map((r) => financialYearOf(r.d).start)]);
  return [...starts].sort((a, b) => b - a).map(financialYear);
}

// ---- Rent from bookings (milestone 23) ----

/**
 * Records a rent payment that reached the host's Stripe account: the rent received
 * and StudyNest's fee taken from it, each with its own receipt number. Called inside
 * the transaction that marks the charge paid; the unique Stripe id makes it run once.
 */
export async function recordRentPayment(
  tx: Db,
  input: { hostId: string; rentCents: Cents; feeCents: Cents; occurredOn: string; bookingRef: string; paymentIntentId: string; description: string; method?: string; feeMethod?: string },
) {
  const rent = await tx
    .insert(ledgerEntries)
    .values({
      hostId: input.hostId,
      kind: "rent_received",
      amountCents: input.rentCents,
      gstCents: 0,
      description: input.description.slice(0, 200),
      occurredOn: input.occurredOn,
      paymentMethod: input.method ?? "Card (Stripe)",
      bookingRef: input.bookingRef,
      stripeObjectId: input.paymentIntentId,
    })
    .returning();
  if (input.feeCents > 0) {
    await tx.insert(ledgerEntries).values({
      hostId: input.hostId,
      kind: "management_fee",
      amountCents: input.feeCents,
      gstCents: await gstFor(tx, "management_fee", input.feeCents, input.occurredOn),
      description: `StudyNest fee on ${input.description}`.slice(0, 200),
      occurredOn: input.occurredOn,
      paymentMethod: input.feeMethod ?? "Taken from the payment",
      bookingRef: input.bookingRef,
      stripeObjectId: `${input.paymentIntentId}:fee`,
    });
  }
  return rent[0]!;
}
