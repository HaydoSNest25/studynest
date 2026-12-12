// Privacy-friendly analytics (D-066): visits, pages, where people came from, and where
// they drop off on the way to a booking. No cookies and nothing tied to an account.
import { Suspense } from "react";
import { BrandLoader } from "@/components/brand-loader";
import { getDb } from "@/db";
import { report, type FunnelStep } from "@/modules/analytics/analytics";
import { requireStaff } from "@/modules/auth/server";
import { DAYS, WeeklyBars } from "../bar-chart";
import { AdminPage, Tab } from "../ui";

const PERIODS = [7, 30, 90] as const;
const card = "rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm";
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const PAGE_NAMES: Record<string, string> = {
  "/": "Home",
  "/rooms": "Find a Room",
  "/rooms/[id]": "A room page",
  "/hosts": "Become a Host",
  "/students": "For Students",
  "/how-it-works": "How It Works",
  "/faq": "FAQ",
  "/contact": "Contact",
  "/sign-up": "Sign Up",
  "/sign-in": "Sign In",
};

export default function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  return (
    <AdminPage title="Analytics">
      <Suspense fallback={<BrandLoader />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/admin/analytics">, "searchParams">) {
  await requireStaff("marketing");
  const asked = Number((await searchParams).days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const r = await report(getDb(), days);
  const deviceTotal = r.devices.reduce((n, d) => n + d.visits, 0);
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-zinc-600">
        Counted by StudyNest itself: no cookies, no outside tracking, and nothing linked to anyone&apos;s account. A
        visit is one browser on one day. Browsers that ask not to be tracked aren&apos;t counted, so real numbers are a
        little higher.
      </p>
      <nav aria-label="Period" className="flex gap-2">
        {PERIODS.map((d) => (
          <Tab key={d} href={`/admin/analytics?days=${d}`} active={d === days}>
            Last {d} Days
          </Tab>
        ))}
      </nav>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Visits" value={r.visits} />
        <Stat label="Pages viewed" value={r.views} />
        <Stat label="Pages per visit" value={r.visits ? (r.views / r.visits).toFixed(1) : "–"} />
      </div>

      <WeeklyBars title="Visits per Day" unit="visits" span={DAYS(days)} weeks={r.daily.map((d) => ({ weekStart: d.day, count: d.visits }))} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Funnel title="Students: from visit to booking" steps={r.studentFunnel} />
        <Funnel title="Hosts: from visit to first room" steps={r.hostFunnel} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Table title="Top Pages" head="Page" rows={r.topPages.map((p) => [PAGE_NAMES[p.path] ? `${PAGE_NAMES[p.path]} (${p.path})` : p.path, p.visits])} />
        <Table title="Where Visits Came From" head="Source" rows={r.referrers.map((x) => [x.name, x.visits])} />
        <Table title="Devices" head="Device" rows={r.devices.map((d) => [`${d.device[0]!.toUpperCase()}${d.device.slice(1)} (${pct(d.visits, deviceTotal)})`, d.visits])} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className={card}>
      <p className="text-sm font-medium text-zinc-600">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums text-zinc-900">{value}</p>
    </div>
  );
}

/** Each step as a share of the first, with the drop from the step before. */
function Funnel({ title, steps }: { title: string; steps: FunnelStep[] }) {
  const first = steps[0]?.count ?? 0;
  return (
    <section className={card} aria-labelledby={`f-${title}`}>
      <h2 id={`f-${title}`} className="font-semibold">{title}</h2>
      <p className="mb-4 text-xs text-zinc-500">The first steps are visits; the later ones are accounts and bookings in the same period.</p>
      <ol className="space-y-3">
        {steps.map((s, i) => {
          const prev = i > 0 ? steps[i - 1]!.count : null;
          const width = first ? Math.max(2, Math.round((Math.min(s.count, first) / first) * 100)) : 0;
          return (
            <li key={s.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-zinc-900">{s.label}</span>
                <span className="tabular-nums text-zinc-900">
                  {s.count}
                  {prev !== null && <span className="ml-2 text-xs text-zinc-500">{pct(s.count, prev)} of the step before</span>}
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-zinc-100" aria-hidden="true">
                <div className="h-2 rounded-full bg-brand-600" style={{ width: `${width}%` }} />
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">{s.note}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Table({ title, head, rows }: { title: string; head: string; rows: [string, number][] }) {
  return (
    <section className={card}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing yet for this period.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th scope="col" className="pb-1 font-medium">{head}</th>
              <th scope="col" className="pb-1 text-right font-medium">Visits</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, n]) => (
              <tr key={name} className="border-t border-zinc-100">
                <td className="max-w-0 truncate py-1.5 pr-2" title={name}>{name}</td>
                <td className="py-1.5 text-right tabular-nums">{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
