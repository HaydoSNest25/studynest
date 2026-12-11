// The price check shown on a room page (D-051). Guidance only, never a valuation.
import { Icon } from "@/components/app/icons";
import { formatAud } from "@/lib/money";
import { BAND_LABEL, MIN_COMPARABLES, type PriceCheck } from "@/modules/pricing/price-check";

const TONE = {
  good: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  fair: "bg-brand-50 text-brand-900 ring-brand-200",
  high: "bg-amber-50 text-amber-900 ring-amber-200",
} as const;
const whole = (c: number) => formatAud(c).replace(/\.00$/, "");

export function PriceBadge({ check }: { check: PriceCheck }) {
  if (!check.ok) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${TONE[check.band]}`}>
      <Icon name="chart" className="size-3.5" />
      {BAND_LABEL[check.band]}
    </span>
  );
}

export function PriceCheckPanel({ check, price, type }: { check: PriceCheck; price: number | null; type: string }) {
  if (!check.ok) {
    return (
      <section aria-labelledby="pricecheck-title" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
        <h2 id="pricecheck-title" className="text-xl font-semibold">Price check</h2>
        <p className="mt-2 text-sm text-zinc-600">
          {check.reason === "no_price"
            ? "This room has no set price, so we can't compare it."
            : `We compare with at least ${MIN_COMPARABLES} similar rooms on StudyNest. There ${check.compared === 1 ? "is" : "are"} only ${check.compared} so far, so we won't guess.`}
        </p>
      </section>
    );
  }
  const span = Math.max(1, check.max - check.min);
  const at = (c: number) => `${Math.min(100, Math.max(0, ((c - check.min) / span) * 100))}%`;
  const diff = check.vsMedianPct === 0 ? "the same as the middle price" : `${Math.abs(check.vsMedianPct)}% ${check.vsMedianPct > 0 ? "above" : "below"} the middle price`;
  return (
    <section aria-labelledby="pricecheck-title" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="pricecheck-title" className="text-xl font-semibold">Price check</h2>
        <PriceBadge check={check} />
      </div>
      <p className="mt-2 text-zinc-700">
        At {price ? whole(price) : ""} a week, this is {diff} for a {type.toLowerCase()} with the same bills setup in {check.areaName}. It costs more than {check.percentile}% of the {check.compared} similar rooms we compared.
      </p>

      <div className="mt-6" aria-hidden>
        <div className="relative h-3 rounded-full bg-zinc-100">
          <div className="absolute inset-y-0 rounded-l-full bg-emerald-200" style={{ left: 0, width: at(check.p25) }} />
          <div className="absolute inset-y-0 bg-brand-200" style={{ left: at(check.p25), width: `calc(${at(check.p75)} - ${at(check.p25)})` }} />
          <div className="absolute inset-y-0 rounded-r-full bg-amber-200" style={{ left: at(check.p75), right: 0 }} />
          <div className="absolute -top-1 h-5 w-0.5 bg-zinc-500" style={{ left: at(check.median) }} />
          {price && <div className="absolute -top-1.5 size-6 -translate-x-1/2 rounded-full border-2 border-surface bg-zinc-900 shadow" style={{ left: at(price) }} />}
        </div>
        <div className="mt-2 flex justify-between text-xs text-zinc-600">
          <span>{whole(check.min)}</span>
          <span>Middle {whole(check.median)}</span>
          <span>{whole(check.max)}</span>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200"><dt className="text-emerald-900">Good price</dt><dd className="font-semibold text-emerald-950">{whole(check.p25)} or less</dd></div>
        <div className="rounded-xl bg-brand-50 p-3 ring-1 ring-brand-200"><dt className="text-brand-900">Fair price</dt><dd className="font-semibold text-brand-950">{whole(check.p25)} to {whole(check.p75)}</dd></div>
        <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200"><dt className="text-amber-900">Above average</dt><dd className="font-semibold text-amber-950">Over {whole(check.p75)}</dd></div>
      </dl>

      <h3 className="mt-6 text-sm font-semibold">Things that often explain the price</h3>
      <ul className="mt-2 space-y-1.5 text-sm text-zinc-700">
        {check.features.map((f) => (
          <li key={f.label} className="flex items-start gap-2">
            <Icon name={f.thisRoom ? "check" : "close"} className={`mt-0.5 size-4 shrink-0 ${f.thisRoom ? "text-brand-700" : "text-zinc-500"}`} />
            <span>{f.label}: {f.thisRoom ? "this room has it" : "not with this room"} · {f.sharePct}% of similar rooms have it</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-zinc-600">
        Compared with {check.compared} approved StudyNest rooms of the same type and bills setup{check.area === "town" ? ` in ${check.areaName}` : check.area === "state" ? ` across ${check.areaName}, as there aren't ${MIN_COMPARABLES} in this town yet` : " across Australia, as there aren't enough nearby yet"}. Guidance only, not a valuation. Hosts set their own prices.
      </p>
    </section>
  );
}
