import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { hostDashboard } from "@/modules/hosts/dashboard";
import { getHostOnboarding, SECTIONS } from "@/modules/hosts/onboarding";
import { formatAud } from "@/lib/money";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { getPlatformSetting, listHostListings } from "@/modules/listings/listings";
import { getPayoutAccount, payoutState, type PayoutAccount } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { getIdentitySession, identityState, type IdentityState } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { submitHostApplication } from "./actions";
import { LISTING_STATUS, SECTION_INFO, STATUS_INFO } from "./labels";
import { addListing } from "./listings/actions";
import { beginIdentityCheck, checkIdentityStatus } from "./identity/actions";
import { beginPayoutSetup, checkPayoutStatus } from "./payouts/actions";

export default function HostHome(props: PageProps<"/host">) {
  return (
    <>
      <h1 className="mb-2 font-display text-3xl font-bold tracking-tight">Your hosting</h1>
      <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
        <Overview {...props} />
      </Suspense>
    </>
  );
}

async function Overview({ searchParams }: PageProps<"/host">) {
  const me = await requireUser({ roles: ["host"] });
  const params = await searchParams;
  const state = await getHostOnboarding(getDb(), me.id);
  const status = STATUS_INFO[state.status];
  const done = SECTIONS.filter((s) => state.sections[s]).length;
  const idOn = identityClient() !== null;
  return (
    <>
      <p className="mb-6 text-zinc-600">
        Status: <strong className="text-zinc-900">{status.label}</strong>
      </p>
      {typeof params.error === "string" && <Alert>{params.error}</Alert>}
      {params.sent && <Alert tone="info">Your details have been sent. We&apos;ll be in touch soon.</Alert>}
      {params.removed && <Alert tone="info">Listing removed.</Alert>}
      {params.payouts && <Alert tone="info">We&apos;ve checked your payout setup with Stripe.</Alert>}
      {params.identity && <Alert tone="info">We&apos;ve checked your photo ID with Stripe.</Alert>}
      {typeof params.saved === "string" && params.saved in SECTION_INFO && (
        <Alert tone="info">Saved: {SECTION_INFO[params.saved as keyof typeof SECTION_INFO].title}.</Alert>
      )}
      <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50 p-5 text-brand-900">
        <p>{status.message}</p>
        {state.host?.reviewNote && state.status !== "submitted" && (
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white p-3 text-zinc-800">
            <strong className="block text-sm text-zinc-500">Note from our team</strong>
            {state.host.reviewNote}
          </p>
        )}
      </div>

      {state.status === "approved" && <ApprovedHost userId={me.id} />}

      <details open={state.status !== "approved"} className="group mb-8">
      <summary className="mb-3 cursor-pointer list-none text-lg font-semibold [&::-webkit-details-marker]:hidden">
        Your details ({done} of {SECTIONS.length} done)
        {state.status === "approved" && <span className="ml-2 text-sm font-normal text-brand-700 group-open:hidden">Show</span>}
      </summary>
      <ol className="space-y-3">
        {SECTIONS.map((section, i) => {
          const info = SECTION_INFO[section];
          const complete = state.sections[section];
          return (
            <li key={section} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5">
              <div>
                <p className="font-semibold">
                  {i + 1}. {info.title}{" "}
                  <span className={`ml-1 text-sm font-medium ${complete ? "text-brand-700" : "text-amber-700"}`}>
                    {complete ? "✓ Done" : "To do"}
                  </span>
                </p>
                <p className="text-sm text-zinc-600">{info.summary}</p>
              </div>
              {state.editable && (
                <Link href={`/host/${section}`} className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                  {complete ? "Edit" : "Start"}
                  <span className="sr-only"> {info.title}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      </details>

      {idOn && ["draft", "submitted", "changes_requested"].includes(state.status) && <PhotoId userId={me.id} />}

      {state.editable && (
        <form action={submitHostApplication} className="rounded-xl border border-zinc-200 bg-white p-5">
          <p className="mb-4 text-sm text-zinc-600">
            {idOn
              ? "When everything is done, send your details to our team. We'll check them and be in touch, usually within two business days."
              : "When everything is done, send your details to our team. We'll then arrange a short video call to see your photo ID. We never keep a copy of it."}
          </p>
          <button
            type="submit"
            disabled={!state.readyToSubmit}
            className="rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send my details for review
          </button>
          {!state.readyToSubmit && <p className="mt-2 text-sm text-zinc-500">Finish every section first.</p>}
        </form>
      )}
    </>
  );
}

async function ApprovedHost({ userId }: { userId: string }) {
  const db = getDb();
  const stripeOn = payoutsClient() !== null;
  const [rows, max, rates, account] = await Promise.all([
    listHostListings(db, userId),
    getPlatformSetting(db, "max_student_rooms_per_host"),
    currentFeeRates(),
    stripeOn ? getPayoutAccount(db, userId) : Promise.resolve(null),
  ]);
  const d = hostDashboard({ listings: rows, payout: stripeOn ? payoutState(account) : null, rates });
  return (
    <>
      <dl className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Student places live" value={String(d.livePlaces)} note={`${d.liveListings} room listing${d.liveListings === 1 ? "" : "s"} approved`} />
        <Stat label="Waiting for review" value={String(d.inReview)} note={d.inReview ? "Usually checked within 2 business days" : "Nothing waiting"} />
        <Stat
          label="Estimated weekly payout"
          value={formatAud(d.weekly.payout)}
          note={d.weekly.gross ? `From ${formatAud(d.weekly.gross)} rent, after our ${rates.managementFeeBps / 100}% fee` : "Once a room is live and booked"}
        />
      </dl>

      {d.needsChanges.length > 0 && (
        <div role="status" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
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

      {!d.allDone && (
        <section aria-labelledby="next-steps" className="mb-8 rounded-xl border border-zinc-200 bg-white p-5">
          <h2 id="next-steps" className="mb-3 text-lg font-semibold">Next steps</h2>
          <ol className="space-y-2">
            {d.steps.map((step) => (
              <li key={step.key} className="flex items-center gap-3">
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.done ? "bg-brand-600 text-white" : "ring-1 ring-zinc-300 text-zinc-400"}`}
                >
                  {step.done ? "✓" : ""}
                </span>
                <span className={step.done ? "text-zinc-500 line-through decoration-zinc-300" : "text-zinc-900"}>
                  {step.label}
                  <span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Rooms rows={rows} max={max} />
      {stripeOn && <Payouts account={account} managementFeeBps={rates.managementFeeBps} />}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5">
      <dt className="text-sm text-zinc-600">{label}</dt>
      <dd className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight">{value}</dd>
      <dd className="mt-1 text-xs text-zinc-500">{note}</dd>
    </div>
  );
}

function Rooms({ rows, max }: { rows: Awaited<ReturnType<typeof listHostListings>>; max: number }) {
  const used = rows.filter((l) => l.status !== "rejected").reduce((n, l) => n + l.studentPlaces, 0);
  return (
    <section className="mb-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Your rooms</h2>
        {used < max && (
          <form action={addListing}>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Add a room
            </button>
          </form>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-zinc-600">
          No rooms yet. Add your first room to get started.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/host/listings/${l.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-5 hover:border-brand-300">
                <span>
                  <span className="block font-semibold">{l.title || "Untitled listing"}</span>
                  <span className="text-sm text-zinc-600">
                    {[l.suburb, l.town].filter(Boolean).join(", ")}
                    {l.weeklyPriceCents ? ` · ${formatAud(l.weeklyPriceCents)} a week` : ""}
                  </span>
                </span>
                <span className="text-sm font-medium text-zinc-700">{LISTING_STATUS[l.status].label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-zinc-500">{used} of {max} student places used.</p>
    </section>
  );
}

const PAYOUT_INFO = {
  not_started: { label: "Not set up", tone: "text-amber-700" },
  in_progress: { label: "Started, not finished", tone: "text-amber-700" },
  action_needed: { label: "Stripe needs more information", tone: "text-amber-700" },
  ready: { label: "✓ Ready to receive rent", tone: "text-brand-700" },
} as const;

const button = "rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700";
const quiet = "rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";

function Payouts({ account, managementFeeBps }: { account: PayoutAccount | null; managementFeeBps: number }) {
  const state = payoutState(account);
  const info = PAYOUT_INFO[state];
  return (
    <section className="mb-10 rounded-xl border border-zinc-200 bg-white p-5">
      <h2 className="mb-1 text-lg font-semibold">Getting paid</h2>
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
        {state !== "ready" && (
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
      </div>
    </section>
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
      "Stripe checked your ID, but it didn't match the name in 'About you' or showed you're under 18. Make sure 'About you' uses the name on your ID; our team will contact you to sort it out on a short video call.",
  },
};

async function PhotoId({ userId }: { userId: string }) {
  const state = identityState(await getIdentitySession(getDb(), userId));
  const info = ID_INFO[state];
  return (
    <section aria-labelledby="photo-id" className="mb-6 rounded-xl border border-zinc-200 bg-white p-5">
      <h2 id="photo-id" className="text-lg font-semibold">Verify your photo ID</h2>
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
    </section>
  );
}
