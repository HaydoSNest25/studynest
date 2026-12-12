"use client";
// The staff affordability calculator (D-020). Shows the working live with the same
// functions the server uses when it saves; the server recalculates from the inputs,
// so nothing typed here is trusted as a result.
import { useState } from "react";
import { CATEGORY_LABEL, FREQUENCY_LABEL, toWeeklyCents, verdict, work, type Category, type Frequency } from "@/modules/affordability/calc";
import { recordAffordability } from "../actions";

type Line = { key: number; category: Category | ""; description: string; amount: string; frequency: Frequency };

const toCents = (v: string) => {
  const clean = v.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null;
  const [d, f = ""] = clean.split(".");
  return Number(d) * 100 + Number(f.padEnd(2, "0"));
};
const aud = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
const field = "block w-full rounded-md border border-zinc-300 bg-surface px-2 py-1.5 text-sm outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export function AffordabilityCalculator({ studentId, maxRentPercent, rentHint, weeksHint }: { studentId: string; maxRentPercent: number; rentHint: string; weeksHint: string }) {
  const [lines, setLines] = useState<Line[]>([{ key: 1, category: "", description: "", amount: "", frequency: "weekly" }]);
  const [savings, setSavings] = useState("");
  const [guarantor, setGuarantor] = useState("");
  const [rent, setRent] = useState(rentHint);
  const [weeks, setWeeks] = useState(weeksHint);

  const valid = lines.filter((l) => l.category && (toCents(l.amount) ?? 0) > 0);
  const w = work(
    valid.map((l) => ({ category: l.category as Category, amountCents: toCents(l.amount)!, frequency: l.frequency })),
    toCents(savings) ?? 0,
    toCents(guarantor) ?? 0,
    maxRentPercent,
  );
  const rentCents = toCents(rent);
  const weeksN = Number(weeks);
  const check = rentCents && rentCents > 0 && Number.isInteger(weeksN) && weeksN > 0 ? verdict(w, rentCents, weeksN) : null;
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <form action={recordAffordability} className="space-y-5">
      <input type="hidden" name="studentId" value={studentId} />
      <fieldset>
        <legend className="mb-2 font-semibold">Money in</legend>
        <p className="mb-3 text-sm text-zinc-600">One line for each regular source you saw proof of. Use the amount after tax. We turn each into a weekly figure (a month is 52 ÷ 12 weeks).</p>
        <div className="space-y-3">
          {lines.map((l, i) => {
            const cents = toCents(l.amount);
            return (
              <div key={l.key} className="grid gap-2 rounded-lg border border-zinc-200 p-3 sm:grid-cols-[1.3fr_1fr_0.8fr_0.9fr_auto]">
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Source {i + 1}</span>
                  <select name={`lines.${i}.category`} value={l.category} onChange={(e) => update(l.key, { category: e.target.value as Category })} className={field}>
                    <option value="">Choose…</option>
                    {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Description (optional)</span>
                  <input name={`lines.${i}.description`} maxLength={80} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} placeholder="e.g. part-time retail" className={field} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Amount ($)</span>
                  <input name={`lines.${i}.amount`} inputMode="decimal" value={l.amount} onChange={(e) => update(l.key, { amount: e.target.value })} className={field} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">How often</span>
                  <select name={`lines.${i}.frequency`} value={l.frequency} onChange={(e) => update(l.key, { frequency: e.target.value as Frequency })} className={field}>
                    {(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}
                  </select>
                </label>
                <div className="flex items-end justify-between gap-2 text-sm sm:flex-col sm:items-end">
                  <span className="tabular-nums text-zinc-700" aria-live="polite">{cents && l.category ? `${aud(toWeeklyCents(cents, l.frequency))}/wk` : "—"}</span>
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="text-red-700 underline">
                      Remove<span className="sr-only"> source {i + 1}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {lines.length < 12 && (
          <button type="button" onClick={() => setLines((ls) => [...ls, { key: Math.max(...ls.map((x) => x.key)) + 1, category: "", description: "", amount: "", frequency: "weekly" }])} className="mt-3 rounded-md px-3 py-1.5 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
            Add Another Source
          </button>
        )}
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Backup for the whole stay</legend>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Savings available ($)</span>
          <input name="savings" inputMode="decimal" value={savings} onChange={(e) => setSavings(e.target.value)} className={field} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Family guarantee in writing ($)</span>
          <input name="guarantor" inputMode="decimal" value={guarantor} onChange={(e) => setGuarantor(e.target.value)} className={field} />
        </label>
      </fieldset>

      <section aria-labelledby="working-title" className="rounded-lg bg-zinc-50 p-4 text-sm">
        <h3 id="working-title" className="mb-2 font-semibold">Working</h3>
        <dl className="grid gap-1 sm:grid-cols-2">
          <dt className="text-zinc-600">Weekly money in</dt><dd className="font-semibold tabular-nums">{aud(w.weeklyIncomeCents)}</dd>
          <dt className="text-zinc-600">Rent covered up to ({maxRentPercent}%)</dt><dd className="font-semibold tabular-nums">{aud(w.maxWeeklyRentCents)} a week</dd>
          <dt className="text-zinc-600">Savings + guarantee</dt><dd className="font-semibold tabular-nums">{aud(w.supportCents)}</dd>
        </dl>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block font-medium">Try a rent ($ a week)</span>
            <input inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} className={field} />
          </label>
          <label>
            <span className="mb-1 block font-medium">For how many weeks</span>
            <input inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value)} className={field} />
          </label>
        </div>
        {check && (
          <p className="mt-3" role="status">
            Rent is {check.rentPercent == null ? "not comparable (no income)" : `${check.rentPercent}% of money in`}
            {check.byIncome ? " (within the rule)" : ""}. Savings + guarantee cover {check.weeksCovered} of {weeksN} weeks
            {check.bySupport ? " (the whole stay)" : ""}. Host would see: <strong>{check.covered ? "Rent covered" : "Rent is a stretch"}</strong>.
          </p>
        )}
      </section>

      <label className="block text-sm">
        <span className="mb-1 block font-medium">Note for the team (optional, no account or reference numbers)</span>
        <textarea name="note" rows={2} maxLength={500} className={field} placeholder="e.g. Two payslips and a Centrelink statement seen." />
      </label>
      <p className="text-sm text-zinc-600">Saving records this working and <strong>deletes every document the student has waiting</strong>. The check lasts 6 months.</p>
      <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-hover">Save Check and Delete Documents</button>
    </form>
  );
}
