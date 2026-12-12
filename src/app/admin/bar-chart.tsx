// A small weekly bar chart for the admin overview. One series, so no legend.
// Hover or focus a week to see its number; "Show as table" gives the same data as text.
import type { Week } from "@/modules/admin/analytics";

const W = 330;
const H = 130;
const TOP = 22; // room for the hover label above the tallest bar
const BOTTOM = 22; // room for the date labels
const PLOT = H - TOP - BOTTOM;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** A bar with 4px rounded top corners and a square base sitting on the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

type Span = { caption: string; latest: string; column: string; bar: string };
const WEEKS: Span = { caption: "Last 12 weeks", latest: "this week", column: "Week starting", bar: "Week of" };
export const DAYS = (n: number): Span => ({ caption: `Last ${n} days`, latest: "today", column: "Day", bar: "" });

export function WeeklyBars({ title, weeks, unit, span = WEEKS }: { title: string; weeks: Week[]; unit: string; span?: Span }) {
  const total = weeks.reduce((n, w) => n + w.count, 0);
  const last = weeks.at(-1)?.count ?? 0;
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const slot = W / Math.max(1, weeks.length);
  const barW = Math.min(18, slot * 0.62);
  const baseline = TOP + PLOT;

  return (
    <figure className="flex flex-col rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-zinc-600">{title}</span>
        <span className="text-xs text-zinc-500">{span.caption}</span>
      </figcaption>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="font-display text-3xl font-bold text-zinc-900 tabular-nums">{total}</span>
        <span className="text-sm text-zinc-500">{last} {span.latest}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full overflow-visible" role="img" aria-label={`${title}: ${total} in the ${span.caption.toLowerCase()}, ${last} ${span.latest}.`}>
        <line x1={0} x2={W} y1={TOP} y2={TOP} className="stroke-zinc-200" strokeDasharray="3 4" />
        <text x={0} y={TOP - 6} className="fill-zinc-500 text-[11px]">
          {max}
        </text>
        <line x1={0} x2={W} y1={baseline} y2={baseline} className="stroke-zinc-300" />
        {weeks.map((w, i) => {
          const h = (w.count / max) * PLOT;
          const x = i * slot + (slot - barW) / 2;
          const label = `${span.bar ? `${span.bar} ` : ""}${shortDate(w.weekStart)}: ${w.count} ${unit}`;
          return (
            <g key={w.weekStart} className="group">
              <title>{label}</title>
              {/* Hit area wider and taller than the bar. */}
              <rect x={i * slot} y={0} width={slot} height={baseline} className="fill-transparent" />
              {w.count > 0 && (
                <path d={barPath(x, baseline - h, barW, h)} className="animate-grow fill-brand-600 transition-opacity group-hover:opacity-80" style={{ ["--i" as string]: i }} />
              )}
              <text
                x={x + barW / 2}
                y={baseline - h - 6}
                textAnchor="middle"
                className="pointer-events-none fill-zinc-900 text-[12px] font-semibold opacity-0 transition-opacity group-hover:opacity-100"
              >
                {w.count}
              </text>
            </g>
          );
        })}
        {weeks.length > 0 && (
          <>
            <text x={0} y={H - 4} className="fill-zinc-500 text-[11px]">
              {shortDate(weeks[0]!.weekStart)}
            </text>
            <text x={W} y={H - 4} textAnchor="end" className="fill-zinc-500 text-[11px]">
              {span.latest[0]!.toUpperCase() + span.latest.slice(1)}
            </text>
          </>
        )}
      </svg>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-brand-700">Show as table</summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th scope="col" className="py-1 font-medium">
                {span.column}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {unit[0]!.toUpperCase() + unit.slice(1)}
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.weekStart} className="border-t border-zinc-100">
                <td className="py-1">{shortDate(w.weekStart)}</td>
                <td className="py-1 text-right tabular-nums">{w.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
