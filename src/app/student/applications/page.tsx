import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { listForStudent, STATUS_LABEL, UNDECIDED } from "@/modules/applications/applications";
import { agreementForApplication } from "@/modules/agreements/agreements";
import { requireUser } from "@/modules/auth/server";
import { withdrawApplicationAction } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function ApplicationsPage(props: PageProps<"/student/applications">) {
  return (
    <>
      <PageHeader title="Your Applications" intro="Rooms you've applied for. Hosts see your profile, your Student verified badge and whether the rent fits what you can afford. Never your documents or income." />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/student/applications">) {
  const me = await requireUser({ roles: ["student"] });
  const q = await searchParams;
  const rows = await Promise.all(
    (await listForStudent(getDb(), me.id)).map(async (r) => ({ ...r, agreement: r.a.status === "offered" || r.a.status === "accepted" ? await agreementForApplication(getDb(), r.a.id) : null })),
  );
  return (
    <>
      <div className="mb-6 space-y-3">
        {q.sent && <Alert tone="info">Application sent. The host has been emailed, and you can message them from your inbox.</Alert>}
        {q.withdrawn && <Alert tone="info">Application withdrawn.</Alert>}
        {q.declinedOffer && <Alert tone="info">Offer declined. The host will see this on their applications page.</Alert>}
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center">
          <Icon name="home" className="mx-auto size-8 text-zinc-400" />
          <p className="mt-2 font-medium text-zinc-900">No applications yet</p>
          <p className="mt-1 text-sm text-zinc-600">Find a room you like and press Apply.</p>
          <Link href="/rooms" className="mt-4 inline-block rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">Find a Room</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ a, title, suburb, town, agreement }) => (
            <li key={a.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/rooms/${a.listingId}`} className="font-semibold text-brand-700 hover:underline">{title ?? "Room"}</Link>
                  <p className="text-sm text-zinc-600">{[suburb, town].filter(Boolean).join(", ")} · {formatAud(a.weeklyPriceCents)} a week</p>
                  <p className="text-sm text-zinc-600">From {shortDate(a.moveInOn)} for {a.weeks} weeks</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-sm font-medium ${a.status === "shortlisted" ? "bg-brand-50 text-brand-800" : a.status === "submitted" ? "bg-zinc-100 text-zinc-800" : "bg-zinc-100 text-zinc-600"}`}>
                  {a.status === "offered" ? "Offer waiting for you" : STATUS_LABEL[a.status]}
                </span>
              </div>
              {a.status === "declined" && a.declineReason && <p className="mt-2 text-sm text-zinc-700">The host said: {a.declineReason}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                {a.conversationId && <Link href={`/student/messages/${a.conversationId}`} className="font-medium text-brand-700 underline">Messages with the host</Link>}
                {agreement && (
                  <Link href={`/agreements/${agreement.id}`} className="font-semibold text-brand-700 underline">{a.status === "offered" ? "Read and sign the offer" : "Your agreement"}</Link>
                )}
                {UNDECIDED.includes(a.status) && (
                  <form action={withdrawApplicationAction}>
                    <input type="hidden" name="applicationId" value={a.id} />
                    <button type="submit" className="font-medium text-red-700 underline">Withdraw<span className="sr-only"> application for {title}</span></button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
