import { referencesForStudent } from "@/modules/stays/references";
import { Greeting } from "@/components/app/greeting";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { StepCard, StepProgress } from "@/components/app/step-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { getStudentProfile, STUDENT_SECTIONS, type StudentSection } from "@/modules/students/profile";
import { listVerifications, verificationState } from "@/modules/students/verification";
import { currentAssessment } from "@/modules/affordability/affordability";
import { listForStudent, UNDECIDED } from "@/modules/applications/applications";
import { agreementForApplication } from "@/modules/agreements/agreements";
import { listBookingsForStudent } from "@/modules/bookings/bookings";
import { finishStays } from "@/modules/stays/stays";
import { STUDENT_SECTION_ICONS, STUDENT_SECTION_INFO, STUDY_TYPES } from "./labels";
import { Journey, Stat } from "@/components/app/journey";
import { STUDENT_NEXT, studentJourney } from "@/modules/students/journey";
import { savedListings } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { ProfilePhotoUploader } from "@/components/photos/profile-photo-uploader";
import { photoStore } from "@/modules/photos/store";
import { deleteStudentPhoto, uploadStudentPhoto } from "./actions";
import { BrandLoader } from "@/components/brand-loader";
import { AdSpot } from "@/components/ads/ad-spot";
import { activePartners } from "@/modules/marketing/marketing";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));


export default function StudentHome(props: PageProps<"/student">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Overview {...props} />
    </Suspense>
  );
}

async function Overview({ searchParams }: PageProps<"/student">) {
  const me = await requireUser({ roles: ["student"] });
  const params = await searchParams;
  const [state, verifications, assessment] = await Promise.all([getStudentProfile(getDb(), me.id), listVerifications(getDb(), me.id), currentAssessment(getDb(), me.id)]);
  await finishStays(getDb());
  const [apps, stays, refs] = await Promise.all([listForStudent(getDb(), me.id), listBookingsForStudent(getDb(), me.id), referencesForStudent(getDb(), me.id)]);
  const offered = apps.find((r) => r.a.status === "offered");
  const offer = offered ? await agreementForApplication(getDb(), offered.a.id) : null;
  const toPay = stays.find((r) => r.b.status === "awaiting_payment");
  const current = stays.filter((r) => r.b.status === "confirmed").sort((x, y) => x.b.startsOn.localeCompare(y.b.startsOn))[0];
  const open = apps.filter((r) => UNDECIDED.includes(r.a.status)).length;
  const next: { text: string; href: string; cta: string }[] = [];
  if (offer && offered) next.push({ text: `You have an offer for ${offered.title ?? "a room"}. Read and sign it within 7 days.`, href: `/agreements/${offer.id}`, cta: "Read the offer" });
  if (toPay) next.push({ text: `Pay ${toPay.nextDue ? formatAud(toPay.nextDue.amountCents) : "the first rent"} to confirm your booking at ${toPay.title ?? "your room"}.`, href: `/bookings/${toPay.b.id}`, cta: "Pay now" });
  if (current) next.push({ text: `Your stay at ${current.title ?? "your room"}, ${longDate(current.b.startsOn)} to ${longDate(current.b.endsOn)}.${current.nextDue ? ` Next rent ${formatAud(current.nextDue.amountCents)} due ${longDate(current.nextDue.dueOn)}.` : ""}`, href: `/bookings/${current.b.id}`, cta: "See booking" });
  if (open) next.push({ text: `${open} application${open === 1 ? "" : "s"} waiting on a host.`, href: "/student/applications", cta: "Applications" });
  const verified = verificationState(verifications);
  const docWaiting = verifications.some((v) => v.method === "document" && v.status === "pending");
  const done = STUDENT_SECTIONS.filter((s) => state.sections[s]).length;
  const first = (state.personal.givenName ?? me.name).split(" ")[0];
  const s = state.student;
  const photoKey = s?.photoKey ?? null;
  const photosOn = Boolean(photoStore());
  const [{ n: savedCount } = { n: 0 }] = await getDb().select({ n: sql<number>`count(*)::int` }).from(savedListings).where(eq(savedListings.userId, me.id));
  const journey = studentJourney({
    profileDone: state.complete,
    verified: verified.state === "verified",
    applied: apps.length > 0,
    offered: Boolean(offer),
    booked: stays.some((r) => r.b.status !== "cancelled"),
    staying: stays.some((r) => r.b.status === "confirmed" || r.b.status === "completed"),
  });
  return (
    <>
      <PageHeader
        title={<Greeting name={first} />}
        intro={
          state.complete
            ? "Your profile is complete. Hosts will see it when you apply for a room."
            : "Fill in your profile so we can match you with rooms and you can apply. It takes about five minutes, and you can save and come back."
        }
      />
      <div className="mb-6 flex flex-wrap gap-3">
        <Link href="/rooms" className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-hover">
          <Icon name="search" className="size-5" />
          {state.complete ? "Find Rooms That Match You" : "Browse Rooms"}
        </Link>
        <Link href="/student/saved" className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
          <Icon name="heart" className="size-5" />
          Saved Rooms
        </Link>
      </div>
      <Journey id="student" doneTitle="All done. Enjoy your stay." steps={journey} next={(k) => STUDENT_NEXT[k]} />

      <dl className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat icon="heart" label="Saved rooms" value={String(savedCount)} note={savedCount ? "Compare them any time" : "Tap Save on rooms you like"} />
        <Stat icon="file" label="Applications waiting" value={String(open)} note={open ? "Hosts usually reply within a few days" : "None waiting on a host"} />
        <Stat icon="bed" label="Bookings" value={String(stays.filter((r) => r.b.status !== "cancelled").length)} note={current ? `Current stay ends ${longDate(current.b.endsOn)}` : "Your stays show here"} />
      </dl>

      {typeof params.saved === "string" && params.saved in STUDENT_SECTION_INFO && (
        <div className="mb-6">
          <Alert tone="info">Saved: {STUDENT_SECTION_INFO[params.saved as StudentSection].title}.</Alert>
        </div>
      )}

      {next.length > 0 && (
        <Panel className="mb-6" title="What's Next" icon="clock">
          <ul className="divide-y divide-zinc-100">
            {next.map((n) => (
              <li key={n.href} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <p className="text-zinc-800">{n.text}</p>
                <Link href={n.href} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">{n.cta}</Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="mb-6" title="Student Check" icon="shield">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-zinc-700">
            {verified.state === "verified"
              ? `Student verified until ${new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" }).format(verified.expiresAt)}.${verified.renewSoon ? " It runs out soon." : ""}`
              : docWaiting
                ? "Our team is checking your document. We'll email you."
                : "Show you're a student with your uni or TAFE email, or a document. Hosts look for the badge."}
          </p>
          {(verified.state !== "verified" || verified.renewSoon) && (
            <Link href="/student/verify" className="rounded-full px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              {docWaiting ? "See Details" : verified.state === "verified" ? "Confirm Again" : "Verify Now"}
            </Link>
          )}
        </div>
      </Panel>

      <Panel className="mb-6" title="Proof You Can Pay the Rent" icon="wallet">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-zinc-700">
            {assessment
              ? `Checked: rent up to ${formatAud(Math.floor((assessment.weeklyIncomeCents * assessment.maxRentPercent) / 100))} a week counts as covered.`
              : "Optional. Our team checks your proof of income, then deletes it. Hosts see only “Rent covered” or “Rent is a stretch”."}
          </p>
          <Link href="/student/income" className="rounded-full px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
            {assessment ? "See Details" : "Add Proof of Income"}
          </Link>
        </div>
      </Panel>

      {/* Folds away once complete, like the host's details card (Hayden, 12 Dec). */}
      <details open={done < STUDENT_SECTIONS.length} className="group mb-6 rounded-2xl border border-zinc-200 bg-surface shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
          <span className="text-lg font-semibold">
            Your profile <span className="font-normal text-zinc-500">({done} of {STUDENT_SECTIONS.length} done)</span>
          </span>
          <Icon name="chevron" className="size-5 text-zinc-400 transition group-open:rotate-90" />
        </summary>
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          <StepProgress done={done} total={STUDENT_SECTIONS.length} />
          <ol className="grid gap-3 sm:grid-cols-2">
            {STUDENT_SECTIONS.map((section) => (
              <li key={section}>
                <StepCard
                  href={`/student/${section}`}
                  title={STUDENT_SECTION_INFO[section].title}
                  summary={STUDENT_SECTION_INFO[section].summary}
                  done={state.sections[section]}
                  icon={STUDENT_SECTION_ICONS[section]}
                />
              </li>
            ))}
          </ol>
        </div>
      </details>

      {(refs.length > 0 || stays.some((x) => x.b.status === "completed")) && (
        <Panel className="mb-6" title="Reference Letters" icon="file">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-zinc-700">
              {refs.length > 0 ? `You have ${refs.length} reference letter${refs.length === 1 ? "" : "s"} from past hosts. Hosts you apply to see them automatically.` : "After a stay ends, ask your host for a reference from the booking page."}
            </p>
            <Link href="/student/references" className="rounded-full px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              {refs.length > 0 ? "See and Share" : "About References"}
            </Link>
          </div>
        </Panel>
      )}

      {s && (
        <Panel className="mb-6" title="Your Photo" icon="user" id="your-photo">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {photoKey ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/student-photos/${encodeURIComponent(me.id)}?v=${encodeURIComponent(photoKey.slice(-12))}`} alt="Your profile photo" className="size-20 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Icon name="user" className="size-9" /></span>
            )}
            <div className="min-w-0 flex-1">
              <p className="mb-3 text-sm text-zinc-600">
                Optional. Hosts see your photo only after you both sign an agreement, so it never affects who gets offered a room. Our team can see it too.
              </p>
              {photosOn ? (
                <div className="flex flex-wrap items-center gap-3">
                  <ProfilePhotoUploader hasPhoto={Boolean(photoKey)} upload={uploadStudentPhoto} />
                  {photoKey && (
                    <form action={deleteStudentPhoto}>
                      <button type="submit" className="text-sm font-medium text-red-700 hover:underline">Remove Photo</button>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-sm text-zinc-500">Photo uploads aren&apos;t switched on yet.</p>
              )}
            </div>
          </div>
        </Panel>
      )}

      {s && (state.sections.study || state.sections.needs) && (
        <Panel title="What We'll Match You On" icon="sparkle" className="mb-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {state.sections.study && (
              <div>
                <dt className="text-zinc-500">Studying</dt>
                <dd>
                  {s.course} · {s.studyType ? STUDY_TYPES[s.studyType] : ""} ·{" "}
                  {state.campus ? `${state.campus.institution}, ${state.campus.name}` : s.institution}
                </dd>
              </div>
            )}
            {state.sections.needs && (
              <>
                <div><dt className="text-zinc-500">Where</dt><dd>{s.preferredTown}</dd></div>
                <div><dt className="text-zinc-500">Budget</dt><dd>Up to {formatAud(s.budgetMaxCents!)} a week</dd></div>
                <div><dt className="text-zinc-500">When</dt><dd>From {longDate(s.moveInFrom!)}, about {s.stayWeeks} weeks</dd></div>
              </>
            )}
          </dl>
        </Panel>
      )}
      <StudentDeals />
      <Suspense fallback={null}>
        <AdSpot slot="student_home" className="mb-6" />
      </Suspense>
    </>
  );
}

async function StudentDeals() {
  const deals = await activePartners(getDb());
  if (deals.length === 0) return null;
  return (
    <Panel className="mb-6" title="Student Deals" icon="sparkle">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-zinc-700">
          {deals.length} offer{deals.length === 1 ? "" : "s"} from partners for moving, insurance, internet and more. Some are affiliate links, so StudyNest may be paid if you sign up.
        </p>
        <Link href="/deals" className="rounded-full px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">See Deals</Link>
      </div>
    </Panel>
  );
}
