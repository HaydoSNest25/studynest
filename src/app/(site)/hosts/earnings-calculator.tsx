"use client";
import { useId, useState } from "react";
import { formatAud } from "@/lib/money";
import { estimateEarnings, type FeeRates } from "@/modules/host-earnings/calculator";

const dollars = (cents: number) => (cents < 0 ? `−${formatAud(-cents)}` : formatAud(cents));
const wholeDollars = (cents: number) => dollars(Math.round(cents / 100) * 100).replace(/\.00$/, "");
const percent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

type Field = { key: string; label: string; hint?: string; min: number; max: number; step: number; prefix?: string };

const FIELDS: Field[] = [
  { key: "bedrooms", label: "Rooms available", min: 1, max: 10, step: 1 },
  { key: "price", label: "Weekly price per room", min: 0, max: 2000, step: 5, prefix: "$" },
  { key: "weeks", label: "Weeks occupied per year", hint: "Allow for breaks between students.", min: 0, max: 52, step: 1 },
  { key: "utilities", label: "Extra utilities per week", hint: "Power, water, internet.", min: 0, max: 1000, step: 1, prefix: "$" },
  { key: "household", label: "Extra household costs per week", hint: "Food or supplies, if included.", min: 0, max: 1000, step: 1, prefix: "$" },
  { key: "setup", label: "One-off setup costs", hint: "Furniture, linen, a lock. Counted in year one.", min: 0, max: 50000, step: 50, prefix: "$" },
];

export function EarningsCalculator({ rates }: { rates: FeeRates }) {
  const id = useId();
  const [values, setValues] = useState<Record<string, string>>({
    bedrooms: "1",
    price: "250",
    weeks: "48",
    utilities: "0",
    household: "0",
    setup: "0",
  });

  const num = (key: string, f: Field) => {
    const n = Math.floor(Number(values[key]));
    return Number.isFinite(n) ? Math.min(Math.max(n, f.min), f.max) : f.min;
  };
  const v = Object.fromEntries(FIELDS.map((f) => [f.key, num(f.key, f)]));
  const r = estimateEarnings(
    {
      bedrooms: Math.max(1, v.bedrooms!),
      weeklyPricePerRoom: v.price! * 100,
      occupiedWeeks: v.weeks!,
      weeklyUtilities: v.utilities! * 100,
      weeklyHousehold: v.household! * 100,
      setupCosts: v.setup! * 100,
    },
    rates,
  );
  const feeLabel = `StudyNest fee (${percent(rates.managementFeeBps)}${rates.gst === "inclusive" ? ", incl. GST" : ""})`;
  const maxSensitivity = Math.max(...r.sensitivity.map((s) => s.payout), 1);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <form className="rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8" onSubmit={(e) => e.preventDefault()}>
        {FIELDS.map((f) => (
          <label key={f.key} htmlFor={`${id}-${f.key}`} className="mb-5 block last:mb-0">
            <span className="mb-1 block text-sm font-medium">{f.label}</span>
            <span className="flex items-center rounded-md border border-zinc-300 focus-within:border-brand-600 focus-within:ring-1 focus-within:ring-brand-600">
              {f.prefix && <span className="pl-3 text-zinc-500">{f.prefix}</span>}
              <input
                id={`${id}-${f.key}`}
                type="number"
                inputMode="numeric"
                min={f.min}
                max={f.max}
                step={f.step}
                value={values[f.key]}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                className="w-full rounded-md px-3 py-2 text-base outline-none"
              />
            </span>
            {f.hint && <span className="mt-1 block text-xs text-zinc-500">{f.hint}</span>}
          </label>
        ))}
      </form>

      <div aria-live="polite" className="space-y-6">
        <div className="rounded-2xl bg-brand-deep p-6 text-white sm:p-8">
          <p className="text-sm font-medium text-on-brand">Estimated yearly payout to you</p>
          <p className="mt-1 font-display text-5xl font-extrabold tracking-tight">{wholeDollars(r.annual.payout)}</p>
          <p className="mt-2 text-on-brand">
            About {wholeDollars(r.monthlyPayout)} a month, before tax and your own costs.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8">
          <table className="w-full text-left text-[15px]">
            <caption className="sr-only">Earnings breakdown</caption>
            <thead>
              <tr className="text-zinc-500">
                <th scope="col" className="pb-2 font-medium" />
                <th scope="col" className="pb-2 text-right font-medium">Per week</th>
                <th scope="col" className="pb-2 text-right font-medium">Per year</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-t border-zinc-100">
                <th scope="row" className="py-2 font-normal">Rent paid by students</th>
                <td className="py-2 text-right">{dollars(r.weekly.gross)}</td>
                <td className="py-2 text-right">{dollars(r.annual.gross)}</td>
              </tr>
              <tr className="border-t border-zinc-100">
                <th scope="row" className="py-2 font-normal">{feeLabel}</th>
                <td className="py-2 text-right">−{dollars(r.weekly.fee)}</td>
                <td className="py-2 text-right">−{dollars(r.annual.fee)}</td>
              </tr>
              <tr className="border-t border-zinc-200 font-semibold">
                <th scope="row" className="py-2">Paid to you</th>
                <td className="py-2 text-right">{dollars(r.weekly.payout)}</td>
                <td className="py-2 text-right">{dollars(r.annual.payout)}</td>
              </tr>
              <tr className="border-t border-zinc-100">
                <th scope="row" className="py-2 font-normal">Your costs entered above</th>
                <td className="py-2 text-right" />
                <td className="py-2 text-right">{r.annualExpenses ? `−${dollars(r.annualExpenses)}` : dollars(0)}</td>
              </tr>
              <tr className="border-t border-zinc-200 font-semibold">
                <th scope="row" className="py-2">After your costs (year one)</th>
                <td className="py-2 text-right" />
                <td className={`py-2 text-right ${r.annualAfterExpenses < 0 ? "text-red-700" : ""}`}>
                  {dollars(r.annualAfterExpenses)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8">
          <h3 className="mb-1 font-bold">If occupancy changes</h3>
          <p className="mb-4 text-sm text-zinc-600">Yearly payout at different numbers of occupied weeks.</p>
          <ul className="space-y-2">
            {r.sensitivity.map((s) => (
              <li key={s.weeks} className="grid grid-cols-[5.5rem_1fr_6.5rem] items-center gap-3 text-sm tabular-nums">
                <span className={s.weeks === v.weeks ? "font-semibold" : ""}>{s.weeks} weeks</span>
                <span className="h-2.5 rounded-full bg-brand-100">
                  <span
                    className="block h-full rounded-full bg-brand-600"
                    style={{ width: `${(s.payout / maxSensitivity) * 100}%` }}
                  />
                </span>
                <span className="text-right">{wholeDollars(s.payout)}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-sm leading-relaxed text-zinc-600">
          <strong>This is an estimate, not a promise of income.</strong> What you earn depends on demand in your area, the
          price agreed, how many weeks your room is occupied, and your own costs. Figures are before income tax; hosting
          income may need to be declared to the ATO, so talk to your accountant. The fee shown is StudyNest&apos;s
          current management fee and may change for new agreements.
        </p>
      </div>
    </div>
  );
}
