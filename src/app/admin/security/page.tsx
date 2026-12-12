import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { Icon } from "@/components/app/icons";
import { Pagination } from "@/components/pagination";
import { getDb } from "@/db";
import { securityEventType } from "@/db/schema";
import { pageHref } from "@/lib/paginate";
import { requireStaff } from "@/modules/auth/server";
import {
  EVENT_LABEL,
  KEEP_DAYS,
  listBlocked,
  listSecurityEvents,
  securityAlerts,
  securityCounts,
  topAddresses,
  type SecurityEventType,
} from "@/modules/security/events";
import { Badge, Notice, SmallButton } from "../ui";
import { blockIpAction, unblockIpAction } from "./actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const field = "rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm";

export default function SecurityPage(props: PageProps<"/admin/security">) {
  return (
    <>
      <PageHeader
        title="Security"
        intro={`Failed sign-ins, too many attempts, refused staff actions and blocked addresses from the last ${KEEP_DAYS} days. Patterns that look like an attack show at the top and in the daily email.`}
      />
      <Suspense fallback={<BrandLoader />}>
        <Monitor {...props} />
      </Suspense>
    </>
  );
}

async function Monitor({ searchParams }: PageProps<"/admin/security">) {
  await requireStaff("tech");
  const params = await searchParams;
  const db = getDb();
  const type = securityEventType.enumValues.find((t) => t === params.type) as SecurityEventType | undefined;
  const [alerts, counts, top, blocked, events] = await Promise.all([
    securityAlerts(db),
    securityCounts(db),
    topAddresses(db),
    listBlocked(db),
    listSecurityEvents(db, Number(typeof params.page === "string" ? params.page : 1), type),
  ]);
  const tiles: { t: SecurityEventType; icon: "key" | "clock" | "shield" | "alert" | "users" }[] = [
    { t: "sign_in_failed", icon: "key" },
    { t: "code_failed", icon: "key" },
    { t: "rate_limited", icon: "clock" },
    { t: "permission_denied", icon: "shield" },
    { t: "blocked_ip", icon: "alert" },
    { t: "admin_signed_in", icon: "users" },
  ];
  return (
    <div className="space-y-8">
      <Notice searchParams={params} />
      <section aria-labelledby="alerts-title">
        <h2 id="alerts-title" className="mb-3 font-semibold">Needs a Look</h2>
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"><Icon name="check" className="size-4" />Nothing unusual right now.</p>
        ) : (
          <ul className="space-y-3">
            {alerts.map((a, i) => (
              <li key={i} className={`rounded-xl border p-4 ${a.level === "high" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <Badge tone={a.level === "high" ? "red" : "amber"}>{a.level === "high" ? "High" : "Medium"}</Badge>
                  {a.title}
                  {a.ip && <span className="font-mono text-sm font-normal">{a.ip}</span>}
                </p>
                <p className="mt-1 text-sm text-zinc-700">{a.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="day-title">
        <h2 id="day-title" className="mb-3 font-semibold">Last 24 Hours</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map(({ t, icon }) => (
            <a key={t} href={`/admin/security?type=${t}#events`} className="rounded-2xl border border-zinc-200 bg-surface p-4 shadow-sm hover:border-brand-300">
              <dt className="flex items-center gap-2 text-sm text-zinc-600"><Icon name={icon} className="size-4 text-brand-700" />{EVENT_LABEL[t]}</dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums">{counts[t]}</dd>
            </a>
          ))}
        </dl>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="top-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <h2 id="top-title" className="mb-3 font-semibold">Busiest Addresses Today</h2>
          {top.length === 0 ? <p className="text-sm text-zinc-600">None.</p> : (
            <ul className="space-y-2 text-sm">
              {top.map((r) => (
                <li key={r.ip} className="flex items-center justify-between gap-2">
                  <span className="font-mono">{r.ip}</span>
                  <span className="text-zinc-600">{r.n} events</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="block-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <h2 id="block-title" className="mb-1 font-semibold">Block an Address</h2>
          <p className="mb-3 text-sm text-zinc-600">Stops sign-ins and sign-ups from that internet address. Use it for clear attacks: shared networks (unis, cafes) can affect many people.</p>
          <form action={blockIpAction} className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm"><span className="mb-1 block font-medium">Address</span><input name="ip" required maxLength={64} className={`${field} w-full font-mono`} autoComplete="off" /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">For</span>
              <select name="days" defaultValue="7" className={`${field} w-full`}>
                <option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="forever">Until removed</option>
              </select>
            </label>
            <label className="text-sm sm:col-span-2"><span className="mb-1 block font-medium">Reason</span><input name="reason" required maxLength={300} className={`${field} w-full`} /></label>
            <div className="sm:col-span-2"><SmallButton danger>Block Address</SmallButton></div>
          </form>
          {blocked.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-zinc-200 pt-3 text-sm">
              {blocked.map((b) => (
                <li key={b.ip} className="flex flex-wrap items-center justify-between gap-2">
                  <span><span className="font-mono">{b.ip}</span> <span className="text-zinc-600">· {b.reason} · {b.expiresAt ? `until ${when(b.expiresAt)}` : "until removed"}</span></span>
                  <form action={unblockIpAction}><input type="hidden" name="ip" value={b.ip} /><SmallButton>Unblock</SmallButton></form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="export-title" className="mb-6 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
        <h2 id="export-title" className="mb-1 font-semibold">De-Identified Export</h2>
        <p className="mb-3 max-w-3xl text-sm text-zinc-600">
          A spreadsheet you can share with an outside IT or security adviser. Addresses and accounts are replaced with
          codes that are new every download, so they can&apos;t be traced back to anyone. Times are rounded to the hour and
          names, emails and browser details are left out. Each download is recorded in the activity log.
        </p>
        <div className="flex flex-wrap gap-2">
          {[7, 30, 90, 180].map((d) => (
            <a key={d} href={`/admin/security/export?days=${d}`} className="rounded-md px-3 py-1.5 text-sm font-medium text-brand-700 ring-1 ring-brand-200 ring-inset hover:bg-brand-50">
              Last {d} Days
            </a>
          ))}
        </div>
      </section>

      <section id="events" aria-labelledby="events-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="events-title" className="font-semibold">Events {type ? `· ${EVENT_LABEL[type]}` : ""} <span className="font-normal text-zinc-600">({events.total})</span></h2>
          {type && <a href="/admin/security#events" className="text-sm font-semibold text-brand-700 underline">Show all</a>}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-surface shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr><th className="p-3 font-medium">When</th><th className="p-3 font-medium">What</th><th className="p-3 font-medium">Address</th><th className="p-3 font-medium">Where</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {events.rows.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-zinc-600">No events.</td></tr>}
              {events.rows.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap p-3">{when(e.occurredAt)}</td>
                  <td className="p-3">{EVENT_LABEL[e.type]}</td>
                  <td className="p-3 font-mono">{e.ip ?? "–"}</td>
                  <td className="p-3 text-zinc-600">{e.path ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={events.page} pages={events.pages} href={(n) => `${pageHref("/admin/security", params, n)}#events`} label="Event pages" />
      </section>
    </div>
  );
}
