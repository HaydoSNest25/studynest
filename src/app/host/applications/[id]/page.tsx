import Link from "next/link";
import { DateInput } from "@/components/date-input";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { ACCESS_NEED } from "@/modules/access/labels";
import { applicationForHost, STATUS_LABEL, UNDECIDED } from "@/modules/applications/applications";
import { agreementForApplication, CONSENT_TEXT } from "@/modules/agreements/agreements";
import { makeOfferAction } from "@/app/agreements/actions";
import { agreementKindFor, maxBondCents } from "@/lib/tenancy-rules";
import { requireUser } from "@/modules/auth/server";
import { RHYTHMS, STUDY_TYPES, VIBES } from "@/app/student/labels";
import { decideApplicationAction } from "../actions";
import { StudentBadges } from "../badges";
import { reviewsAboutStudent } from "@/modules/stays/stays";
import { referencesForStudent } from "@/modules/stays/references";
import { averageAspects } from "@/modules/stays/review-aspects";
import { AspectBars } from "@/components/rating-input";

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
  const agreement = await agreementForApplication(getDb(), a.id);
  const [pastReviews, references] = await Promise.all([reviewsAboutStudent(getDb(), a.studentId), referencesForStudent(getDb(), a.studentId)]);
  const reviewAspects = averageAspects(pastReviews, "host");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
  const field = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2";
  return (
    <>
      <h1 className="mt-4 mb-1 font-display text-2xl font-bold tracking-tight sm:text-3xl"><span translate="no">{s.firstName}</span>{s.pronouns && <span className="ml-2 align-middle text-base font-normal text-zinc-600">({s.pronouns})</span>} Wants to Stay In {view.title}</h1>
      <p className="mb-4 text-zinc-600">{STATUS_LABEL[a.status]} · From {longDate(a.moveInOn)} for {a.weeks} weeks · {formatAud(a.weeklyPriceCents)} a week</p>
      <div className="mb-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.done === "shortlisted" && <Alert tone="info">Shortlisted. We&apos;ve let <span translate="no">{s.firstName}</span> know.</Alert>}
        {q.done === "declined" && <Alert tone="info">Declined. We&apos;ve let <span translate="no">{s.firstName}</span> know.</Alert>}
        <StudentBadges verified={view.verified} rent={view.rent} />
        <p className="text-sm text-zinc-500">
          &ldquo;Rent covered&rdquo; means our team has checked proof of <span translate="no">{s.firstName}</span>&apos;s money in, and this room&apos;s rent fits within our affordability rule, or savings or a family guarantee cover the whole stay.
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
          <Panel title="About Them" icon="user">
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
          <Panel title="Reviews from Past Hosts" icon="sparkle">
            {pastReviews.length === 0 ? (
              <p className="text-zinc-600">No reviews yet. Most students are new to StudyNest.</p>
            ) : (
              <>
              {reviewAspects.length > 0 && <div className="mb-4"><AspectBars aspects={reviewAspects} /></div>}
              <ul className="space-y-3">
                {pastReviews.map((r) => (
                  <li key={r.id}>
                    <p className="text-sm text-zinc-600">{r.rating} out of 5 · {new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "Australia/Sydney" }).format(r.at)}</p>
                    <p translate="no" className="whitespace-pre-wrap text-zinc-800">{r.body}</p>
                  </li>
                ))}
              </ul>
              </>
            )}
          </Panel>
          <Panel title="Reference Letters" icon="file">
            {references.length === 0 ? (
              <p className="text-zinc-600">No reference letters yet.</p>
            ) : (
              <ul className="space-y-4">
                {references.map((r) => (
                  <li key={r.id} className="rounded-lg bg-zinc-50 p-4 ring-1 ring-zinc-200">
                    <p className="text-sm text-zinc-600">
                      From {r.hostFirstName ?? "a host"}{r.town ? ` in ${r.town}` : ""} · {r.wouldHostAgain ? "Would host again" : "Wouldn't host again"}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-zinc-800">{r.letter}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <aside>
          {UNDECIDED.includes(a.status) ? (
            <div className="space-y-6">
              <Panel title="Make an Offer" icon="key">
                <div id="offer" />
                {(() => {
                  const kind = agreementKindFor(view.accommodationType ?? "room_in_home");
                  return (
                  <form action={makeOfferAction} className="space-y-3 text-sm">
                    <input type="hidden" name="applicationId" value={a.id} />
                    {kind === "lodger" ? (
                      <p className="text-zinc-600">Stays of 13 weeks or less are paid all up front by the student (in NSW and WA your listing also needs its short-term rental registration number). Longer stays are paid weekly. You need payouts set up first.</p>
                    ) : (
                      <p className="text-zinc-600">
                        {kind === "tenancy"
                          ? "This place uses a residential tenancy agreement for its state. Rent is paid weekly, never more than 2 weeks ahead. You need payouts set up first."
                          : "This place uses an occupancy agreement, with your organisation's own terms if you've added them in Agreement Terms. Fees are paid weekly. You need payouts set up first."}
                      </p>
                    )}
                    <label className="block"><span className="mb-1 block font-medium">Start date</span>
                      <DateInput name="startsOn" required min={today} defaultValue={a.moveInOn >= today ? a.moveInOn : today} className={field} />
                    </label>
                    <label className="block"><span className="mb-1 block font-medium">Length (weeks)</span>
                      <input type="number" name="weeks" required min={1} max={104} defaultValue={a.weeks} className={field} />
                    </label>
                    <label className="block"><span className="mb-1 block font-medium">Notice to end (weeks)</span>
                      <input type="number" name="noticeWeeks" required min={1} max={8} defaultValue={2} className={field} />
                    </label>
                    {kind !== "lodger" && (
                      <label className="block"><span className="mb-1 block font-medium">{kind === "tenancy" ? "Bond (dollars, up to 4 weeks' rent)" : "Security deposit (dollars, up to 2 weeks' fee)"}</span>
                        <input type="number" name="bondDollars" min={0} max={Math.floor(maxBondCents(kind, a.weeklyPriceCents) / 100)} defaultValue={0} className={field} />
                        <span className="mt-1 block text-xs text-zinc-500">StudyNest never holds it. The agreement explains how it&apos;s paid and lodged in your state.</span>
                      </label>
                    )}
                    {kind === "tenancy" && (
                      <label className="flex items-start gap-2"><input type="checkbox" name="infoGiven" required className="mt-1" /><span>I&apos;ll give the student my state&apos;s information for new tenants and a condition report before they sign.</span></label>
                    )}
                    <p className="text-zinc-600">Rent stays at {formatAud(a.weeklyPriceCents)} a week, as applied for. We fill the agreement from your listing (address, bills, house rules).</p>
                    <label className="block"><span className="mb-1 block font-medium">Type your full name to sign</span>
                      <input name="typedName" required maxLength={120} autoComplete="name" className={field} />
                    </label>
                    <label className="flex items-start gap-2"><input type="checkbox" name="consent" required className="mt-1" /><span>{CONSENT_TEXT}</span></label>
                    <button type="submit" className="w-full rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-hover">Sign and Send Offer</button>
                    <p className="text-xs text-zinc-500"><span translate="no">{s.firstName}</span> gets 7 days to sign. You can withdraw the offer until then.</p>
                  </form>
                  );
                })()}
              </Panel>
              <Panel title="Or" icon="check">
                {a.status === "submitted" && (
                  <form action={decideApplicationAction} className="mb-4">
                    <input type="hidden" name="applicationId" value={a.id} />
                    <button name="decision" value="shortlist" className="w-full rounded-md px-4 py-2 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Shortlist</button>
                    <p className="mt-1 text-xs text-zinc-500">Tells <span translate="no">{s.firstName}</span> you&apos;re interested. You can still decline later.</p>
                  </form>
                )}
                <form action={decideApplicationAction} className="space-y-2">
                  <input type="hidden" name="applicationId" value={a.id} />
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">Reason (optional, <span translate="no">{s.firstName}</span> sees it)</span>
                    <input name="reason" maxLength={300} className={field} />
                  </label>
                  <button name="decision" value="decline" className="w-full rounded-md px-4 py-2 font-medium text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50">Decline</button>
                </form>
              </Panel>
            </div>
          ) : (
            <Panel title={STATUS_LABEL[a.status]} icon="check">
              {a.declineReason && <p className="text-sm text-zinc-700">{a.declineReason}</p>}
              {agreement && <Link href={`/agreements/${agreement.id}`} className="font-medium text-brand-700 underline">Open the agreement</Link>}
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}
