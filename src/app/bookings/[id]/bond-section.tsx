// Bond or security deposit for a tenancy or occupancy booking (D-075).
import { DateInput } from "@/components/date-input";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { bondForBooking } from "@/modules/bookings/bonds";
import { sydneyToday } from "@/modules/ledger/ledger";
import { bondLodgedAction, bondPaidAction, bondReleasedAction } from "../bond-actions";

const field = "block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2";
const small = "whitespace-nowrap rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover";
const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

const STATUS = {
  awaiting_payment: "Not paid yet",
  paid_to_host: "Paid to the host, waiting to be lodged",
  lodged: "Lodged with the bond authority",
  held_by_host: "Held by the host",
  released: "Paid back",
} as const;

export async function BondSection({ bookingId, viewer, q }: { bookingId: number; viewer: { id: string; roles: readonly Role[] }; q: Record<string, string | string[] | undefined> }) {
  const data = await bondForBooking(getDb(), viewer, bookingId);
  if (!data) return null;
  const { bond, role, rule, heldBy } = data;
  const word = bond.kind === "tenancy" ? "bond" : "security deposit";
  const holder = bond.kind === "tenancy" ? "landlord" : "provider";
  const today = sydneyToday();
  const late = bond.status === "paid_to_host" && bond.lodgeBy !== null && bond.lodgeBy < today;
  return (
    <section id="bond" aria-labelledby="bond-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
      <h2 id="bond-title" className="mb-1 text-lg font-semibold">{bond.kind === "tenancy" ? "Bond" : "Security Deposit"}</h2>
      {q.bondPaid && <p role="status" className="mb-3 text-sm text-brand-800">Saved.</p>}
      {q.bondLodged && <p role="status" className="mb-3 text-sm text-brand-800">Lodgement saved. The student can see the bond number.</p>}
      {q.bondReleased && <p role="status" className="mb-3 text-sm text-brand-800">Saved. Both of you can see how it was paid back.</p>}
      <dl className="mb-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
        <dt className="text-zinc-500">Amount</dt>
        <dd className="font-semibold">{formatAud(bond.amountCents)}</dd>
        <dt className="text-zinc-500">Status</dt>
        <dd className={late ? "font-semibold text-red-700" : ""}>{STATUS[bond.status]}{late ? ` (it should have been lodged by ${longDate(bond.lodgeBy!)})` : ""}</dd>
        <dt className="text-zinc-500">Held by</dt>
        <dd>{heldBy === "authority" ? rule.authority : `the ${holder}`}</dd>
        {bond.lodgementRef && (
          <>
            <dt className="text-zinc-500">Bond number</dt>
            <dd translate="no" className="font-mono">{bond.lodgementRef}{bond.lodgedOn ? ` · lodged ${longDate(bond.lodgedOn)}` : ""}</dd>
          </>
        )}
        {bond.status === "released" && (
          <>
            <dt className="text-zinc-500">Paid back</dt>
            <dd>{formatAud(bond.toStudentCents ?? 0)} to the student, {formatAud(bond.toHostCents ?? 0)} to the {holder}, on {longDate(bond.releasedOn!)}</dd>
            {bond.releaseNote && (
              <>
                <dt className="text-zinc-500">Why</dt>
                <dd translate="no">{bond.releaseNote}</dd>
              </>
            )}
          </>
        )}
      </dl>
      <p className="mb-4 text-sm text-zinc-600">
        StudyNest never holds the {word}.{" "}
        {heldBy === "authority"
          ? `It belongs with ${rule.authority}. If it's paid to the ${holder}, they must lodge it ${rule.lodgeRule}. At the end of the stay it's paid back through the authority.`
          : `The ${holder} keeps it safe and pays it back, less anything agreed or ordered by a tribunal, within 14 days after the stay ends.`}{" "}
        <a href={rule.url} className="font-medium text-brand-700 underline" rel="noopener noreferrer" target="_blank">Official information</a>
      </p>

      {bond.status === "awaiting_payment" && role !== "staff" && (
        <form action={bondPaidAction} className="space-y-3 text-sm">
          <input type="hidden" name="bookingId" value={bookingId} />
          <p className="font-medium">{role === "student" ? `Paid your ${word}? Record it here.` : `Has the student paid the ${word}? Record it here.`}</p>
          <fieldset className="space-y-1">
            <legend className="sr-only">Paid to</legend>
            {heldBy === "authority" && (
              <label className="flex items-center gap-2"><input type="radio" name="paidTo" value="authority" required /> Straight to {rule.authority}</label>
            )}
            <label className="flex items-center gap-2"><input type="radio" name="paidTo" value="host" required defaultChecked={heldBy !== "authority"} /> To the {holder}</label>
          </fieldset>
          <label className="block"><span className="mb-1 block font-medium">Date paid</span>
            <DateInput name="paidOn" required max={today} defaultValue={today} className={field} />
          </label>
          {heldBy === "authority" && (
            <label className="block"><span className="mb-1 block font-medium">Bond number (if paid straight to the authority)</span>
              <input name="lodgementRef" maxLength={40} className={field} />
            </label>
          )}
          <button type="submit" className={small}>Record Payment</button>
        </form>
      )}

      {bond.status === "paid_to_host" && role === "host" && (
        <form action={bondLodgedAction} className="space-y-3 text-sm">
          <input type="hidden" name="bookingId" value={bookingId} />
          <p className="font-medium">Lodge it with {rule.authority}{bond.lodgeBy ? ` by ${longDate(bond.lodgeBy)}` : ""}, then record the bond number.</p>
          <label className="block"><span className="mb-1 block font-medium">Date lodged</span>
            <DateInput name="lodgedOn" required max={today} defaultValue={today} className={field} />
          </label>
          <label className="block"><span className="mb-1 block font-medium">Bond number</span>
            <input name="lodgementRef" required minLength={3} maxLength={40} className={field} />
          </label>
          <button type="submit" className={small}>Record Lodgement</button>
        </form>
      )}

      {(bond.status === "lodged" || bond.status === "held_by_host") && role !== "student" && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-brand-700">Record how the {word} was paid back</summary>
          <form action={bondReleasedAction} className="mt-3 space-y-3">
            <input type="hidden" name="bookingId" value={bookingId} />
            <label className="block"><span className="mb-1 block font-medium">Back to the student (dollars)</span>
              <input name="toStudentDollars" type="number" min={0} step="0.01" max={bond.amountCents / 100} defaultValue={bond.amountCents / 100} required className={field} />
            </label>
            <label className="block"><span className="mb-1 block font-medium">Date</span>
              <DateInput name="releasedOn" required max={today} defaultValue={today} className={field} />
            </label>
            <label className="block"><span className="mb-1 block font-medium">If part was kept, why (agreed, or tribunal order)</span>
              <input name="note" maxLength={500} className={field} />
            </label>
            <button type="submit" className={small}>Save</button>
          </form>
        </details>
      )}
    </section>
  );
}
