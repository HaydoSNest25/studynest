import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { listForHost, STATUS_LABEL } from "@/modules/applications/applications";
import { requireUser } from "@/modules/auth/server";
import { StudentBadges } from "./badges";
import { BrandLoader } from "@/components/brand-loader";

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function HostApplicationsPage() {
  return (
    <>
      <PageHeader
        title="Applications"
        intro="Students who want to stay. You see their profile and two badges: whether we've checked they're a student, and whether the rent fits the money we've checked they have. You never see their documents or income."
      />
      <Suspense fallback={<BrandLoader />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const me = await requireUser({ roles: ["host"] });
  const rows = await listForHost(getDb(), me.id);
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center">
        <Icon name="receipt" className="mx-auto size-8 text-zinc-400" />
        <p className="mt-2 font-medium text-zinc-900">No applications yet</p>
        <p className="mt-1 text-sm text-zinc-600">When a student applies for one of your live rooms, it shows here and we email you.</p>
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.application.id}>
          <Link href={`/host/applications/${r.application.id}`} className="block rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm transition hover:border-brand-300">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-zinc-900"><span translate="no">{r.studentName}</span> · {r.title}</p>
                <p className="text-sm text-zinc-600">From {shortDate(r.application.moveInOn)} for {r.application.weeks} weeks · {formatAud(r.application.weeklyPriceCents)} a week</p>
              </div>
              <span className="text-sm font-medium text-zinc-700">{STATUS_LABEL[r.application.status]}</span>
            </div>
            <div className="mt-3"><StudentBadges verified={r.verified} rent={r.rent} /></div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
