import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { ACCESS_NEED } from "@/modules/access/labels";
import { applicationForHost, OPEN, STATUS_LABEL } from "@/modules/applications/applications";
import { requireUser } from "@/modules/auth/server";
import { RHYTHMS, STUDY_TYPES, VIBES } from "@/app/student/labels";
import { decideApplicationAction } from "../actions";
import { StudentBadges } from "../badges";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function ApplicationPage(props: PageProps<"/host/applications/[id]">) {
  return (
    <>
      <Link href="/host/applications" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        All applications
      </Link>
      <Suspense fallback={<div aria-busy className="mt-6 h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Application {...props} />
      </Suspense>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="text-zinc-900">{children}</dd>
    </div>
  );
}

async function Application({ params, searchParams }: PageProps<"/host/applications/[id]">) {
  const me = await requireUser({ roles: ["host"] });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const view = await applicationForHost(getDb(), me.id, id);
  if (!view) notFound();
  const q = await searchParams;
  const a = view.application;
  const s = view.student;
  return (
    <>
      <h1 className="mt-4 mb-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">{s.firstName} wants to stay in {view.title}</h1>
      <p className="mb-4 text-zinc-600">{STATUS_LABEL[a.status]} · From {longDate(a.moveInOn)} for {a.weeks} weeks · {formatAud(a.weeklyPriceCents)} a week</p>
      <div className="mb-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.done === "shortlisted" && <Alert tone="info">Shortlisted. We&apos;ve let {s.firstName} know.</Alert>}
        {q.done === "declined" && <Alert tone="info">Declined. We&apos;ve let {s.firstName} know.</Alert>}
        <StudentBadges verified={view.verified} rent={view.rent} />
        <p className="text-sm text-zinc-500">
          &ldquo;Rent covered&rdquo; means our team has checked proof of {s.firstName}&apos;s money in, and this room&apos;s rent fits within our affordability rule, or savings or a family guarantee cover the whole stay.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Panel title={`${s.firstName}'s note`} icon="message">
            <p className="whitespace-pre-wrap text-zinc-800">{a.message}</p>
            {a.conversationId && (
              <Link href={`/host/messages/${a.conversationId}`} className="mt-3 inline-block font-medium text-brand-700 underline">Reply in messages</Link>
            )}
          </Panel>
          <Panel title="About them" icon="user">
            {s.about && <p className="mb-4 whitespace-pre-wrap text-zinc-800">{s.about}</p>}
            <dl className="grid gap-3 sm:grid-cols-2">
              <Row label="Studying">{[s.course, s.studyType ? STUDY_TYPES[s.studyType] : null].filter(Boolean).join(" · ") || "Not given"}</Row>
              <Row label="Where">{s.where ?? "Not given"}</Row>
              <Row label="Study dates">{s.studyStartsOn ? `${longDate(s.studyStartsOn)}${s.studyEndsOn ? ` to ${longDate(s.studyEndsOn)}` : ""}` : "Not given"}</Row>
              <Row label="Smokes or vapes">{s.smokes == null ? "Not given" : s.smokes ? "Yes" : "No"}</Row>
              <Row label="Pet">{s.pet ?? "None"}</Row>
              <Row label="Routine">{s.rhythm ? RHYTHMS[s.rhythm] : "Not given"}</Row>
              <Row label="Home they'd like">{s.vibe ? VIBES[s.vibe] : "Not given"}</Row>
              <Row label="Access needs">{s.accessNeeds.length ? s.accessNeeds.map((n) => ACCESS_NEED[n]).join("; ") : "None given"}</Row>
            </dl>
            <p className="mt-4 text-xs text-zinc-500">Phone, email and emergency contact are shared once a stay is agreed.</p>
          </Panel>
        </div>
        <aside>
          {OPEN.includes(a.status) ? (
            <Panel title="Your decision" icon="check">
              {a.status === "submitted" && (
                <form action={decideApplicationAction} className="mb-4">
                  <input type="hidden" name="applicationId" value={a.id} />
                  <button name="decision" value="shortlist" className="w-full rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-hover">Shortlist</button>
                  <p className="mt-1 text-xs text-zinc-500">Tells {s.firstName} you&apos;re interested. You can still decline later.</p>
                </form>
              )}
              <form action={decideApplicationAction} className="space-y-2">
                <input type="hidden" name="applicationId" value={a.id} />
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Reason (optional, {s.firstName} sees it)</span>
                  <input name="reason" maxLength={300} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
                </label>
                <button name="decision" value="decline" className="w-full rounded-md px-4 py-2 font-medium text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50">Decline</button>
              </form>
            </Panel>
          ) : (
            <Panel title="Closed" icon="check">
              <p className="text-sm text-zinc-700">{STATUS_LABEL[a.status]}{a.declineReason ? `: ${a.declineReason}` : "."}</p>
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}
