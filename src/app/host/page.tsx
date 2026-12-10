import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getHostOnboarding, SECTIONS } from "@/modules/hosts/onboarding";
import { formatAud } from "@/lib/money";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { getPlatformSetting, listHostListings } from "@/modules/listings/listings";
import { getPayoutAccount, payoutState } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { submitHostApplication } from "./actions";
import { LISTING_STATUS, SECTION_INFO, STATUS_INFO } from "./labels";
import { addListing } from "./listings/actions";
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
  return (
    <>
      <p className="mb-6 text-zinc-600">
        Status: <strong className="text-zinc-900">{status.label}</strong>
      </p>
      {typeof params.error === "string" && <Alert>{params.error}</Alert>}
      {params.sent && <Alert tone="info">Your details have been sent. We&apos;ll be in touch soon.</Alert>}
      {params.removed && <Alert tone="info">Listing removed.</Alert>}
      {params.payouts && <Alert tone="info">We&apos;ve checked your payout setup with Stripe.</Alert>}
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

      {state.status === "approved" && <Rooms userId={me.id} />}
      {state.status === "approved" && payoutsClient() && <Payouts userId={me.id} />}

      <h2 className="mb-3 text-lg font-semibold">Your details ({done} of {SECTIONS.length} done)</h2>
      <ol className="mb-8 space-y-3">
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

      {state.editable && (
        <form action={submitHostApplication} className="rounded-xl border border-zinc-200 bg-white p-5">
          <p className="mb-4 text-sm text-zinc-600">
            When everything is done, send your details to our team. We&apos;ll then arrange a short video call to see your
            photo ID. We never keep a copy of it.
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

async function Rooms({ userId }: { userId: string }) {
  const db = getDb();
  const [rows, max] = await Promise.all([listHostListings(db, userId), getPlatformSetting(db, "max_student_rooms_per_host")]);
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

async function Payouts({ userId }: { userId: string }) {
  const [account, rates] = await Promise.all([getPayoutAccount(getDb(), userId), currentFeeRates()]);
  const state = payoutState(account);
  const info = PAYOUT_INFO[state];
  return (
    <section className="mb-10 rounded-xl border border-zinc-200 bg-white p-5">
      <h2 className="mb-1 text-lg font-semibold">Getting paid</h2>
      <p className={`mb-3 text-sm font-medium ${info.tone}`}>{info.label}</p>
      <p className="mb-3 text-sm text-zinc-600">
        Rent is paid into your own Stripe account and Stripe sends it to your bank. Stripe&apos;s card fee and our{" "}
        {rates.managementFeeBps / 100}% fee (GST included) come out on the way. Stripe checks your identity and bank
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
