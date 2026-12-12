import Link from "next/link";
import { ADMIN_NAV } from "./admin-nav-items";
import { allowedPermissions, PERMISSION_INFO, type Permission } from "@/modules/security/permissions";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/app/icons";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { dashboardCounts } from "@/modules/admin/admin";
import { attention, marketplace, trends } from "@/modules/admin/analytics";
import { requireUser } from "@/modules/auth/server";
import { WeeklyBars } from "./bar-chart";

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the overview" className="space-y-6">
      <div className="h-9 w-64 animate-pulse rounded-lg bg-zinc-200/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-zinc-200/60" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-zinc-200/50" />
    </div>
  );
}

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone: "Australia/Sydney" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

type Kpi = { label: string; value: string; note?: string; href: string; icon: IconName };

async function Overview({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const denied = (await searchParams).denied;
  const allowed: string[] = [...(await allowedPermissions(getDb(), me)), ...(me.roles.includes("admin") ? ["admin"] : [])];
  const canOpen = (href: string) => {
    const item = ADMIN_NAV.flatMap((g) => g.items).find((i) => href === i.href || href.startsWith(`${i.href}?`));
    return !item?.need || allowed.includes(item.need);
  };
  const db = getDb();
  const now = new Date();
  const [queue, mk, counts, t] = await Promise.all([attention(db, now), marketplace(db), dashboardCounts(db), trends(db)]);
  const waiting = queue.filter((q) => q.count > 0 && canOpen(q.href));
  const kpis: Kpi[] = [
    { label: "Rooms live", value: String(mk.liveListings), note: `${counts.placesLive} student places`, href: "/admin/supply", icon: "bed" },
    { label: "Stays under way or booked", value: String(mk.activeBookings), note: `${mk.awaitingPayment} waiting for first rent`, href: "/admin/bookings", icon: "receipt" },
    { label: "Open applications", value: String(mk.openApplications), note: `${counts.students} students signed up`, href: "/admin/bookings", icon: "file" },
    { label: "Hosts", value: String(counts.hosts), note: `${counts.users} accounts in total`, href: "/admin/hosts", icon: "home" },
    { label: "Rent through StudyNest", value: formatAud(mk.rent30d), note: "Last 30 days", href: "/admin/bookings", icon: "wallet" },
    { label: "Fees earned", value: formatAud(mk.fees30d), note: "Last 30 days", href: "/admin/bookings", icon: "chart" },
    { label: "Fee invoices unpaid", value: formatAud(mk.invoicesUnpaid), note: "Bank and Centrepay stays", href: "/admin/payment-watch", icon: "inbox" },
    { label: "Problems open", value: String(mk.openProblems), note: mk.safetyProblems ? `${mk.safetyProblems} about safety` : "None about safety", href: "/admin/problems", icon: "alert" },
  ];

  return (
    <div className="space-y-8">
      {typeof denied === "string" && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          That area isn&apos;t one of your jobs{denied in PERMISSION_INFO ? ` (${PERMISSION_INFO[denied as Permission].label})` : ""}. Ask an admin to tick it for you in All accounts.
        </p>
      )}
      <div className="animate-rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">
            {new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Sydney" }).format(now)}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-900">
            {greeting(now)}, {me.name.split(" ")[0]}
          </h1>
        </div>
        <p className="text-sm text-zinc-600">
          {waiting.length === 0 ? "Nothing is waiting on staff." : `${waiting.reduce((n, q) => n + q.count, 0)} things are waiting on staff.`}
        </p>
      </div>

      <section aria-labelledby="queue" className="animate-rise rounded-2xl border border-zinc-200 bg-surface shadow-sm" style={{ ["--i" as string]: 1 }}>
        <h2 id="queue" className="flex items-center gap-2 border-b border-zinc-100 px-5 py-4 text-base font-semibold text-zinc-900">
          <Icon name="inbox" className="size-5 text-brand-700" />
          Needs Attention
        </h2>
        {waiting.length === 0 ? (
          <p className="flex items-center gap-2 px-5 py-6 text-sm text-zinc-600">
            <Icon name="check" className="size-5 text-brand-700" />
            All clear. New work shows up here and beside the menu items.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {waiting.map((q) => (
              <li key={q.key}>
                <Link href={q.href} className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-zinc-50">
                  <span
                    className={`flex min-w-10 items-center justify-center rounded-lg px-2 py-1 font-display text-lg font-bold tabular-nums ${q.urgent ? "bg-red-100 text-red-800" : "bg-brand-50 text-brand-800"}`}
                  >
                    {q.count}
                  </span>
                  <span className="flex-1 text-sm font-medium text-zinc-800">
                    {q.label}
                    {q.urgent && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Urgent</span>}
                  </span>
                  <Icon name="chevron" className="size-4 text-zinc-400 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="numbers">
        <h2 id="numbers" className="mb-3 text-base font-semibold text-zinc-900">
          Marketplace
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k, i) => (
            <Link
              key={k.label}
              href={k.href}
              style={{ ["--i" as string]: i + 2 }}
              className="animate-rise group rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md motion-reduce:hover:translate-y-0"
            >
              <span className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-600">{k.label}</span>
                <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Icon name={k.icon} className="size-[18px]" />
                </span>
              </span>
              <span className="mt-2 block font-display text-2xl font-bold text-zinc-900 tabular-nums">{k.value}</span>
              {k.note && <span className="mt-0.5 block text-xs text-zinc-500">{k.note}</span>}
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="trends">
        <h2 id="trends" className="mb-3 text-base font-semibold text-zinc-900">
          Weekly Activity
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <WeeklyBars title="New Accounts" weeks={t.signups} unit="new accounts" />
          <WeeklyBars title="Applications" weeks={t.applications} unit="applications" />
          <WeeklyBars title="Bookings" weeks={t.bookings} unit="bookings" />
        </div>
      </section>
    </div>
  );
}
