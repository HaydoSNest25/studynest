import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon, type IconName } from "@/components/app/icons";
import { hostDashboard, hostJourney, type JourneyStep } from "@/modules/hosts/dashboard";
import { getHostOnboarding, SECTIONS, type HostStatus, type Section } from "@/modules/hosts/onboarding";
import { formatAud } from "@/lib/money";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { getPlatformSetting, listHostListings, reconfirmState } from "@/modules/listings/listings";
import { getPayoutAccount, payoutState, type PayoutAccount } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { getIdentitySession, identityState, type IdentityState } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { hostPhotoState } from "@/modules/hosts/host-photo";
import { photoStore } from "@/modules/photos/store";
import { deleteHostPhoto } from "./profile-photo/actions";
import { HostPhotoUploader } from "./profile-photo/uploader";
import { listBackgroundChecks, summariseChecks, type CheckSummary } from "@/modules/background-checks/background-checks";
import { submitHostApplication } from "./actions";
import { LISTING_STATUS, SECTION_INFO, STATUS_INFO } from "./labels";
import { addListing } from "./listings/actions";
import { beginIdentityCheck, checkIdentityStatus } from "./identity/actions";
import { beginPayoutSetup, checkPayoutStatus } from "./payouts/actions";

type HostListing = Awaited<ReturnType<typeof listHostListings>>[number];

const SECTION_ICONS: Record<Section, IconName> = { about: "user", home: "home", permission: "key", safety: "shield" };
const PILL: Record<HostStatus, string> = {
  draft: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  submitted: "bg-amber-50 text-amber-800 ring-amber-200",
  changes_requested: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-brand-50 text-brand-800 ring-brand-200",
  declined: "bg-red-50 text-red-800 ring-red-200",
};

export default function HostHome(props: PageProps<"/host">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview {...props} />
    </Suspense>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy className="animate-pulse">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Your hosting</h1>
      <div className="mt-8 h-28 rounded-2xl bg-zinc-200/60" />
      <div className="mt-6 h-48 rounded-2xl bg-zinc-200/60" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

async function Overview({ searchParams }: PageProps<"/host">) {
  const me = await requireUser({ roles: ["host"] });
  const db = getDb();
  const params = await searchParams;
  const idOn = identityClient() !== null;
  const stripeOn = payoutsClient() !== null;
  const [state, rows, idSession, account, checks] = await Promise.all([
    getHostOnboarding(db, me.id),
    listHostListings(db, me.id),
    idOn ? getIdentitySession(db, me.id) : Promise.resolve(null),
    stripeOn ? getPayoutAccount(db, me.id) : Promise.resolve(null),
    listBackgroundChecks(db, me.id),
  ]);
  const police = summariseChecks(checks, state.host?.adultsInHome ?? null);
  const status = STATUS_INFO[state.status];
  const done = SECTIONS.filter((s) => state.sections[s]).length;
  const journey = hostJourney({
    status: state.status,
    identity: idOn ? identityState(idSession) : null,
    roomsSent: rows.some((l) => l.status !== "draft"),
    roomsLive: rows.filter((l) => l.status === "approved").length,
    payout: stripeOn ? payoutState(account) : null,
    policeClear: police.state === "clear",
  });
  const message =
    state.status === "submitted" && !idOn
      ? `${status.message} We'll also arrange a quick video call to see your photo ID.`
      : status.message;
  const first = me.name.split(" ")[0];
  const approved = state.status === "approved";

  return (
    <>
      <PageHeader title={approved ? `Welcome back, ${first}` : "Your hosting"} intro={message}>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ${PILL[state.status]}`}>
          <span className="sr-only">Status: </span>
          {status.label}
        </span>
      </PageHeader>

      <div className="space-y-3 empty:hidden [&:not(:empty)]:mb-6">
        {typeof params.error === "string" && <Alert>{params.error}</Alert>}
        {params.sent && <Alert tone="info">Your details have been sent. We&apos;ll be in touch soon.</Alert>}
        {params.removed && <Alert tone="info">Listing removed.</Alert>}
        {params.payouts && <Alert tone="info">We&apos;ve checked your payout setup with Stripe.</Alert>}
        {params.identity && <Alert tone="info">We&apos;ve checked your photo ID with Stripe.</Alert>}
        {typeof params.saved === "string" && params.saved in SECTION_INFO && (
          <Alert tone="info">Saved: {SECTION_INFO[params.saved as keyof typeof SECTION_INFO].title}.</Alert>
        )}
      </div>

      <Journey steps={journey} />

      {state.host?.reviewNote && state.status !== "submitted" && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <p className="mb-1 text-sm font-semibold">Note from our team</p>
          <p className="whitespace-pre-wrap">{state.host.reviewNote}</p>
        </div>
      )}

      {(approved || state.status === "submitted") && <PoliceChecks s={police} />}

      {approved && <ApprovedHost rows={rows} account={account} stripeOn={stripeOn} />}

      <details open={!approved} className="group mb-6 rounded-2xl border border-zinc-200 bg-surface shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
          <span className="text-lg font-semibold">
            Your details <span className="font-normal text-zinc-500">({done} of {SECTIONS.length} done)</span>
          </span>
          <Icon name="chevron" className="size-5 text-zinc-400 transition group-open:rotate-90" />
        </summary>
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${(done / SECTIONS.length) * 100}%` }} />
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {SECTIONS.map((section) => {
              const info = SECTION_INFO[section];
              const complete = state.sections[section];
              const body = (
                <>
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${complete ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700"}`}>
                    <Icon name={complete ? "check" : SECTION_ICONS[section]} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-zinc-900">{info.title}</span>
                    <span className="block text-sm text-zinc-600">{info.summary}</span>
                    <span className={`mt-1 block text-sm font-medium ${complete ? "text-brand-700" : "text-amber-700"}`}>
                      {complete ? "Done" : "To do"}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={section}>
                  {state.editable ? (
                    <Link
                      href={`/host/${section}`}
                      className="flex h-full items-start gap-3 rounded-xl border border-zinc-200 p-4 transition hover:border-brand-300 hover:bg-brand-50/40"
                    >
                      {body}
                      <span className="sr-only">{complete ? "Edit" : "Start"} {info.title}</span>
                      <span aria-hidden className="self-center text-sm font-medium text-brand-700">{complete ? "Edit" : "Start"}</span>
                    </Link>
                  ) : (
                    <div className="flex h-full items-start gap-3 rounded-xl border border-zinc-200 p-4">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </details>

      {state.host && state.status !== "declined" && (
        <YourProfile
          hostId={me.id}
          firstName={first}
          host={state.host}
          approved={approved}
          policeClear={police.state === "clear"}
          photosOn={photoStore() !== null}
        />
      )}

      {idOn && ["draft", "submitted", "changes_requested"].includes(state.status) && <PhotoId state={identityState(idSession)} />}

      {state.editable && (
        <Panel className="mb-6">
          <form action={submitHostApplication} className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-lg text-sm text-zinc-600">
              {state.readyToSubmit
                ? "All done? Send your details to our team. We'll check them and be in touch, usually within two business days."
                : "Finish every section first, then send your details to our team."}
              {!idOn && " We'll then arrange a short video call to see your photo ID. We never keep a copy of it."}
            </p>
            <button
              type="submit"
              disabled={!state.readyToSubmit}
              className="rounded-full bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send my details for review
            </button>
          </form>
        </Panel>
      )}
    </>
  );
}

function Journey({ steps }: { steps: JourneyStep[] }) {
  const current = steps.find((s) => s.state === "current");
  return (
    <Panel className="mb-6">
      <h2 className="sr-only">Your progress</h2>
      <ol className="flex flex-col gap-4 md:flex-row md:gap-0">
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex gap-3 md:flex-1 md:flex-col md:items-center md:text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={`absolute -top-4 left-[15px] h-4 w-0.5 md:top-[15px] md:right-1/2 md:left-auto md:h-0.5 md:w-full ${step.state === "upcoming" ? "bg-zinc-200" : "bg-brand-600"}`}
              />
            )}
            <span
              aria-hidden
              className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                step.state === "done"
                  ? "bg-brand-600 text-white"
                  : step.state === "current"
                    ? "bg-surface text-brand-700 ring-2 ring-brand-600"
                    : "bg-surface text-zinc-400 ring-1 ring-zinc-300"
              }`}
            >
              {step.state === "done" ? <Icon name="check" className="size-4" /> : i + 1}
            </span>
            <span className="md:mt-2 md:px-1">
              <span className={`block text-sm font-semibold ${step.state === "upcoming" ? "text-zinc-500" : "text-zinc-900"}`}>
                {step.label}
                <span className="sr-only">{step.state === "done" ? " (done)" : step.state === "current" ? " (next)" : " (later)"}</span>
              </span>
              <span className="block text-xs text-zinc-500">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      {current && (
        <p className="mt-5 flex items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <Icon name="sparkle" className="size-4 shrink-0" />
          <span>
            <strong>Next:</strong> {NEXT_HINT[current.key] ?? current.label}
          </span>
        </p>
      )}
    </Panel>
  );
}

function PoliceChecks({ s }: { s: CheckSummary }) {
  const day = (iso: string) => new Intl.DateTimeFormat("en-AU", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <Panel className="mb-6" title="Police checks" icon="shield" id="police-checks">
      {s.state === "clear" ? (
        <p className={`text-sm font-medium ${s.expiringSoon ? "text-amber-700" : "text-brand-700"}`}>
          {s.expiringSoon ? `Renew soon: valid until ${day(s.until)}` : `✓ Everyone in your home is checked, valid until ${day(s.until)}`}
        </p>
      ) : s.state === "needs_review" ? (
        <p className="text-sm font-medium text-amber-700">Our team is reviewing a check and will be in touch.</p>
      ) : (
        <p className="text-sm font-medium text-amber-700">
          To do: {s.covered} of {s.required} adult{s.required === 1 ? "" : "s"} checked
        </p>
      )}
      <p className="mt-2 text-sm text-zinc-600">
        To keep students safe, every adult who lives in your home (you included) needs a current National Police Check
        before a room goes live. Our team will contact you to arrange it. We record only the outcome and date, never a copy
        of the certificate. Checks are renewed every 3 years.
      </p>
    </Panel>
  );
}

type HostRow = NonNullable<Awaited<ReturnType<typeof getHostOnboarding>>["host"]>;

function YourProfile(props: { hostId: string; firstName: string; host: HostRow; approved: boolean; policeClear: boolean; photosOn: boolean }) {
  const { host } = props;
  const photo = hostPhotoState(host);
  const place = [host.suburb, host.town].filter(Boolean).join(", ");
  return (
    <Panel className="mb-6" title="Your profile" icon="user" id="your-profile">
      <p className="mb-4 text-sm text-zinc-600">
        This is how students will see you once StudyNest opens in your town. A friendly, clear photo of your face helps
        students feel at ease. Your surname, phone and address are never shown.
      </p>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex flex-1 items-start gap-4 rounded-xl border border-zinc-200 p-4">
          {photo === "none" ? (
            <span aria-hidden className="flex size-20 shrink-0 items-center justify-center rounded-full bg-brand-100 font-display text-2xl font-bold text-brand-800">
              {props.firstName.slice(0, 1).toUpperCase()}
            </span>
          ) : (
            // Plain img: the photo is private and served by our own checked route.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/host-photos/${encodeURIComponent(props.hostId)}?v=${encodeURIComponent(host.photoKey!.slice(-12))}`}
              alt="Your profile photo"
              className="size-20 shrink-0 rounded-full object-cover"
            />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-zinc-900">{props.firstName}</p>
            {place && <p className="text-sm text-zinc-500">Host in {place}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-medium">
              {props.approved && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-brand-800 ring-1 ring-brand-200">ID checked</span>}
              {props.policeClear && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-brand-800 ring-1 ring-brand-200">Police checked</span>}
            </div>
            {host.about && <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm text-zinc-700">{host.about}</p>}
          </div>
        </div>
        <div className="sm:w-56">
          <p className={`mb-3 text-sm font-medium ${photo === "approved" ? "text-brand-700" : "text-amber-700"}`}>
            {photo === "none" ? "No photo yet" : photo === "pending" ? "Photo waiting for our team to check" : "✓ Photo approved"}
          </p>
          {props.photosOn ? (
            <div className="flex flex-wrap items-center gap-3">
              <HostPhotoUploader hasPhoto={photo !== "none"} />
              {photo !== "none" && (
                <form action={deleteHostPhoto}>
                  <button type="submit" className="text-sm font-medium text-red-700 hover:underline">Remove photo</button>
                </form>
              )}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Photo uploads aren&apos;t switched on yet.</p>
          )}
        </div>
      </div>
    </Panel>
  );
}

const NEXT_HINT: Record<string, string> = {
  police: "our team will contact you to arrange a police check for each adult in your home.",
  details: "finish the four sections below, then send them to us.",
  id: "verify your photo ID with Stripe below. It takes about two minutes.",
  review: "sit tight while our team checks your details. We'll email you.",
  room: "add your first room with photos, a weekly price and dates.",
  live: "our team is checking your room. We'll email you once it's live.",
  paid: "connect Stripe so rent can be paid straight to your bank.",
};

async function ApprovedHost({ rows, account, stripeOn }: { rows: HostListing[]; account: PayoutAccount | null; stripeOn: boolean }) {
  const db = getDb();
  const [max, rates] = await Promise.all([getPlatformSetting(db, "max_student_rooms_per_host"), currentFeeRates()]);
  const d = hostDashboard({ listings: rows, rates });
  return (
    <>
      <dl className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon="bed" label="Student places live" value={String(d.livePlaces)} note={`${d.liveListings} room listing${d.liveListings === 1 ? "" : "s"} approved`} />
        <Stat icon="clock" label="Waiting for review" value={String(d.inReview)} note={d.inReview ? "Usually checked within 2 business days" : "Nothing waiting"} />
        <Stat
          icon="wallet"
          label="Estimated weekly payout"
          value={formatAud(d.weekly.payout)}
          note={d.weekly.gross ? `From ${formatAud(d.weekly.gross)} rent, after our ${rates.managementFeeBps / 100}% fee` : "Once a room is live and booked"}
        />
      </dl>

      {d.needsChanges.length > 0 && (
        <div role="status" className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <p className="mb-2 font-semibold">Our team has asked for changes</p>
          <ul className="space-y-1">
            {d.needsChanges.map((l) => (
              <li key={l.id}>
                <Link href={`/host/listings/${l.id}`} className="underline">{l.title || "Untitled listing"}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Rooms rows={rows} max={max} />
      {stripeOn && <Payouts account={account} managementFeeBps={rates.managementFeeBps} />}
    </>
  );
}

function Stat({ icon, label, value, note }: { icon: IconName; label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
      <dt className="flex items-center gap-2 text-sm text-zinc-600">
        <Icon name={icon} className="size-4 text-brand-700" />
        {label}
      </dt>
      <dd className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight">{value}</dd>
      <dd className="mt-1 text-xs text-zinc-500">{note}</dd>
    </div>
  );
}

function Rooms({ rows, max }: { rows: HostListing[]; max: number }) {
  const used = rows.filter((l) => l.status !== "rejected").reduce((n, l) => n + l.studentPlaces, 0);
  return (
    <Panel className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon name="bed" /></span>
          Your rooms
        </h2>
        {used < max && (
          <form action={addListing}>
            <button type="submit" className={button}>
              Add a room
            </button>
          </form>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center">
          <Icon name="bed" className="mx-auto size-8 text-zinc-400" />
          <p className="mt-2 font-medium text-zinc-900">No rooms yet</p>
          <p className="text-sm text-zinc-600">Add your first room with a few photos and a weekly price. Our team checks it before students can see it.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/host/listings/${l.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 p-4 transition hover:border-brand-300 hover:bg-brand-50/40">
                <span>
                  <span className="block font-semibold">{l.title || "Untitled listing"}</span>
                  <span className="text-sm text-zinc-600">
                    {[l.suburb, l.town].filter(Boolean).join(", ")}
                    {l.weeklyPriceCents ? ` · ${formatAud(l.weeklyPriceCents)} a week` : ""}
                  </span>
                </span>
                <span className="flex flex-wrap gap-2">
                  {reconfirmState(l) !== "ok" && (
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">Yearly check due</span>
                  )}
                  <span className="rounded-full bg-zinc-100 px-3 py-1 text-sm font-medium text-zinc-700">{LISTING_STATUS[l.status].label}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-500">
        <p>{used} of {max} student places used.</p>
        {rows.length > 0 && (
          <a href="/host/listings-export" download className="font-medium text-brand-700 hover:underline">
            Download as spreadsheet (CSV)
          </a>
        )}
      </div>
    </Panel>
  );
}

const PAYOUT_INFO = {
  not_started: { label: "Not set up", tone: "text-amber-700" },
  in_progress: { label: "Started, not finished", tone: "text-amber-700" },
  reviewing: { label: "Stripe is checking your details", tone: "text-amber-700" },
  action_needed: { label: "Stripe needs more information", tone: "text-amber-700" },
  ready: { label: "✓ Ready to receive rent", tone: "text-brand-700" },
} as const;

const button = "rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover";
const quiet = "rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";

function Payouts({ account, managementFeeBps }: { account: PayoutAccount | null; managementFeeBps: number }) {
  const state = payoutState(account);
  const info = PAYOUT_INFO[state];
  return (
    <Panel className="mb-6" title="Getting paid" icon="wallet" id="getting-paid">
      <p className={`mb-3 text-sm font-medium ${info.tone}`}>{info.label}</p>
      <p className="mb-3 text-sm text-zinc-600">
        Rent is paid into your own Stripe account and Stripe sends it to your bank. Stripe&apos;s card fee and our{" "}
        {managementFeeBps / 100}% fee (GST included) come out on the way. Stripe checks your identity and bank
        details itself; StudyNest never sees them.
      </p>
      <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Test mode: we&apos;re still setting up payments, so no real money moves yet and you can use Stripe&apos;s test
        details.
      </p>
      <div className="flex flex-wrap gap-3">
        {state !== "ready" && state !== "reviewing" && (
          <form action={beginPayoutSetup}>
            <button type="submit" className={button}>
              {state === "not_started"
                ? "Set up payouts with Stripe"
                : state === "in_progress"
                  ? "Continue setup with Stripe"
                  : "Give Stripe the missing details"}
            </button>
          </form>
        )}
        {account && (
          <form action={checkPayoutStatus}>
            <button type="submit" className={quiet}>Check status</button>
          </form>
        )}
        <Link href="/host/payments" className="self-center text-sm font-medium text-brand-700 underline">
          Payouts, receipts and statements
        </Link>
      </div>
    </Panel>
  );
}

const ID_INFO: Record<IdentityState, { label: string; tone: string; message: string }> = {
  not_started: {
    label: "To do",
    tone: "text-amber-700",
    message: "Take a photo of your driver licence, passport or photo card, then a quick selfie. It takes about two minutes on your phone or computer.",
  },
  in_progress: { label: "Started, not finished", tone: "text-amber-700", message: "Pick up where you left off." },
  retry: {
    label: "Please try again",
    tone: "text-amber-700",
    message: "Stripe couldn't read your ID that time. Try again in good light, with the whole card in view and no glare.",
  },
  processing: {
    label: "Being checked",
    tone: "text-zinc-700",
    message: "Stripe is checking your ID. This usually takes a few minutes.",
  },
  passed: { label: "✓ Verified", tone: "text-brand-700", message: "Your photo ID has been verified. Thanks!" },
  needs_staff: {
    label: "We'll be in touch",
    tone: "text-amber-700",
    message:
      "Stripe checked your ID, but it didn't match the name in 'About you' or showed you're under 18. Make sure 'About you' uses the name on your ID. Our team will contact you to sort it out.",
  },
};

function PhotoId({ state }: { state: IdentityState }) {
  const info = ID_INFO[state];
  return (
    <Panel className="mb-6" title="Verify your photo ID" icon="id" id="photo-id">
      <p className={`mb-2 text-sm font-medium ${info.tone}`}>{info.label}</p>
      <p className="mb-3 text-sm text-zinc-600">{info.message}</p>
      {state !== "passed" && state !== "needs_staff" && (
        <p className="mb-4 text-xs text-zinc-500">
          This happens on Stripe&apos;s secure page. Stripe keeps the images; StudyNest only learns whether the check
          passed. Test mode: use Stripe&apos;s test options, not a real ID.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {(state === "not_started" || state === "in_progress" || state === "retry") && (
          <form action={beginIdentityCheck}>
            <button type="submit" className={button}>
              {state === "not_started" ? "Verify my ID with Stripe" : state === "retry" ? "Try again" : "Continue with Stripe"}
            </button>
          </form>
        )}
        {(state === "processing" || state === "in_progress") && (
          <form action={checkIdentityStatus}>
            <button type="submit" className={quiet}>Check status</button>
          </form>
        )}
      </div>
    </Panel>
  );
}
