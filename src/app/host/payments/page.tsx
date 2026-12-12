import { BillingMethodPanel } from "./billing-method";
import { getBillingMethod } from "@/modules/billing/methods";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { eq } from "drizzle-orm";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { parseEnv } from "@/lib/env";
import { getPaymentDetails, invoicesForHost } from "@/modules/bookings/offline";
import { DirectPayments, FeeInvoices } from "./direct";
import { accountNumberOf } from "@/modules/accounts/accounts";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { hostProfiles } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { hostFinancialYears, isGstRegistered, KIND_LABEL, listHostEntries, type LedgerRow } from "@/modules/ledger/ledger";
import { getPayoutAccount, payoutState, type PayoutAccount, type PayoutState } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { stripeLogDetail, type StripeBalance, type StripePayout } from "@/modules/payouts/stripe";
import { beginPayoutSetup, checkPayoutStatus } from "../payouts/actions";
import { FEE_STATUS, longDate, PAYOUT_STATUS, signedAud } from "./format";

export default function PaymentsPage(props: PageProps<"/host/payments">) {
  return (
    <>
      <PageHeader
        title="Payments"
        intro="Your Stripe account, money sent to your bank, and a receipt for everything between you and StudyNest."
      />
      <Suspense fallback={<div aria-busy className="h-64 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Payments searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type StripeMoney = { balance: StripeBalance; payouts: StripePayout[] } | "unavailable" | null;

async function Payments({ searchParams }: Pick<PageProps<"/host/payments">, "searchParams">) {
  const me = await requireUser({ roles: ["host"] });
  const params = await searchParams;
  const db = getDb();
  const stripe = payoutsClient();
  const [profile, account, rows, years, rates, gstRegistered] = await Promise.all([
    db.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, me.id)).then((r) => r[0]),
    getPayoutAccount(db, me.id),
    listHostEntries(db, me.id),
    hostFinancialYears(db, me.id),
    currentFeeRates(),
    isGstRegistered(db),
  ]);

  // Live from Stripe each visit: the host's own balance and payouts. If Stripe is
  // slow or down the rest of the page still works.
  let money: StripeMoney = null;
  if (stripe && account) {
    try {
      const [balance, payouts] = await Promise.all([stripe.retrieveBalance(account.stripeAccountId), stripe.listPayouts(account.stripeAccountId)]);
      money = { balance, payouts };
    } catch (error) {
      // Let Next's own render signals (prerender aborts) through; they aren't Stripe failures.
      unstable_rethrow(error);
      console.error("Reading Stripe balance failed:", stripeLogDetail(error));
      money = "unavailable";
    }
  }
  const error = typeof params.error === "string" ? params.error : null;
  const [details, invoices, accountNumber, billingMethod] = await Promise.all([getPaymentDetails(db, me.id), invoicesForHost(db, me.id), accountNumberOf(db, me.id), getBillingMethod(db, me.id)]);

  return (
    <div className="space-y-6">
      {error && <Alert>{error}</Alert>}
      {params.payouts && <Alert tone="info">We&apos;ve checked your payout setup with Stripe.</Alert>}
      <StripeAccount
        on={stripe !== null}
        approved={profile?.status === "approved"}
        account={account}
        managementFeeBps={rates.managementFeeBps}
      />
      {params.direct && <Alert tone="info">Bank transfer and Centrepay details saved.</Alert>}
      {params.invoicePaid && <Alert tone="info">Payment received. Thank you: the invoice is marked paid.</Alert>}
      {params.invoicePending && <Alert tone="info">Stripe hasn&apos;t confirmed that payment yet. It will show as paid here once it does.</Alert>}
      {params.method === "saved" && <Alert tone="info">Saved. StudyNest fees will be charged to it automatically.</Alert>}
      {params.method === "pending" && <Alert tone="info">Stripe hasn&apos;t finished saving it yet. Refresh in a minute.</Alert>}
      <BillingMethodPanel method={billingMethod} on={Boolean(parseEnv(process.env).STRIPE_SECRET_KEY) && profile?.status === "approved"} />
      {money && <StripeMoneyPanel money={money} />}
      <FeeInvoices rows={invoices} payTo={parseEnv(process.env).FEE_INVOICE_PAY_TO ?? null} accountNumber={accountNumber} cardOn={Boolean(parseEnv(process.env).STRIPE_SECRET_KEY)} />
      <DirectPayments details={details} />
      <Receipts rows={rows} gstRegistered={gstRegistered} />
      <Statements years={years} />
    </div>
  );
}

const STATE: Record<PayoutState, { label: string; tone: string }> = {
  not_started: { label: "Not set up yet", tone: "bg-zinc-100 text-zinc-700 ring-zinc-200" },
  in_progress: { label: "Started, not finished", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  reviewing: { label: "Stripe is checking your details", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  action_needed: { label: "Stripe needs more details", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  ready: { label: "Ready to receive rent", tone: "bg-brand-50 text-brand-800 ring-brand-200" },
};

const button = "rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover";
const quiet = "rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";
const pill = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset";

function StripeAccount({ on, approved, account, managementFeeBps }: { on: boolean; approved: boolean; account: PayoutAccount | null; managementFeeBps: number }) {
  const state = payoutState(account);
  return (
    <Panel title="Your Stripe account" icon="wallet" id="stripe-account">
      {!on ? (
        <p className="text-sm text-zinc-600">Payments aren&apos;t switched on yet. We&apos;ll let you know when you can connect your bank account.</p>
      ) : !approved && !account ? (
        <p className="text-sm text-zinc-600">You can connect your bank account through Stripe once your hosting is approved.</p>
      ) : (
        <>
          <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className={`${pill} ${STATE[state].tone}`}>{STATE[state].label}</span>
            {account && account.requirementsDue > 0 && (
              <span className="text-zinc-600">Stripe needs {account.requirementsDue} more detail{account.requirementsDue === 1 ? "" : "s"}.</span>
            )}
          </p>
          <p className="mb-3 text-sm text-zinc-600">
            Students pay rent into your own Stripe account, and Stripe sends it to your bank. Stripe&apos;s card fee and
            our {managementFeeBps / 100}% fee come out on the way, and you get a receipt for our fee here. Stripe checks
            your identity and bank details; StudyNest never sees them.
          </p>
          <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Test mode: no real money moves yet. Use Stripe&apos;s test details when it asks.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {state !== "ready" && state !== "reviewing" && (
              <form action={beginPayoutSetup}>
                <input type="hidden" name="from" value="payments" />
                <button type="submit" className={button}>
                  {state === "not_started" ? "Set Up Payouts with Stripe" : state === "in_progress" ? "Continue Setup with Stripe" : "Give Stripe the Missing Details"}
                </button>
              </form>
            )}
            {account && (
              <form action={checkPayoutStatus}>
                <input type="hidden" name="from" value="payments" />
                <button type="submit" className={quiet}>Check Status</button>
              </form>
            )}
            {account && (
              <a href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 underline">
                Open your Stripe dashboard<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-zinc-50 p-4 ring-1 ring-zinc-200">
      <p className="text-sm text-zinc-600">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-zinc-900">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{hint}</p>
    </div>
  );
}

function StripeMoneyPanel({ money }: { money: Exclude<StripeMoney, null> }) {
  return (
    <Panel title="Money in Stripe" icon="clock" id="stripe-money">
      {money === "unavailable" ? (
        <p className="text-sm text-zinc-600">We couldn&apos;t reach Stripe just now. Your balance and payouts will show again shortly, or you can see them in your Stripe dashboard.</p>
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <Stat label="Available" value={formatAud(money.balance.availableCents)} hint="Ready to go to your bank on the next payout." />
            <Stat label="On its way" value={formatAud(money.balance.pendingCents)} hint="Rent Stripe is still clearing, usually 2 to 3 business days." />
          </div>
          <h3 className="mb-2 font-semibold text-zinc-900">Payouts to your bank</h3>
          {money.payouts.length === 0 ? (
            <Empty icon="wallet" title="No payouts yet">
              When students pay rent, Stripe sends it to your bank automatically and each payout shows here.
            </Empty>
          ) : (
            <Table head={["Arrives", "Amount", "Status"]}>
              {money.payouts.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-4">{longDate(p.arrivalDate)}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{p.currency === "AUD" ? formatAud(p.amountCents) : `${(p.amountCents / 100).toFixed(2)} ${p.currency}`}</td>
                  <td className="py-2.5">{PAYOUT_STATUS[p.status]}</td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </Panel>
  );
}

function Receipts({ rows, gstRegistered }: { rows: LedgerRow[]; gstRegistered: boolean }) {
  const newestFirst = [...rows].reverse();
  return (
    <Panel title="Receipts" icon="receipt" id="receipts">
      {newestFirst.length === 0 ? (
        <Empty icon="receipt" title="Nothing yet">
          Receipts for a police check fee and its refund appear here. Once students can book, your rent and StudyNest&apos;s
          fee will be listed here too.
        </Empty>
      ) : (
        <Table head={["Date", "Receipt", "What", "Amount"]}>
          {newestFirst.map((r) => (
            <tr key={r.id} className={r.cancelledBy ? "text-zinc-400" : ""}>
              <td className="py-2.5 pr-4 whitespace-nowrap">{longDate(r.occurredOn)}</td>
              <td className="py-2.5 pr-4">
                <Link href={`/host/payments/documents/${r.id}`} className="font-medium text-brand-700 underline">{r.documentNumber}</Link>
              </td>
              <td className="py-2.5 pr-4">
                {KIND_LABEL[r.kind]}
                {r.feeStatus && <span className={`${pill} ml-2 ${FEE_STATUS[r.feeStatus].tone}`}>{FEE_STATUS[r.feeStatus].label}</span>}
                {r.cancels && <span className="block text-xs text-zinc-500">Cancels {r.cancels}</span>}
              </td>
              <td className={`py-2.5 text-right tabular-nums ${r.signedCents < 0 ? "" : "text-brand-700"}`}>{signedAud(r.signedCents)}</td>
            </tr>
          ))}
        </Table>
      )}
      <p className="mt-4 text-xs text-zinc-500">
        {gstRegistered
          ? "Our fees include GST. Each tax invoice shows the GST amount."
          : "StudyNest isn't registered for GST yet, so our receipts don't include GST."}
      </p>
    </Panel>
  );
}

function Statements({ years }: { years: { start: number; label: string; from: string; to: string }[] }) {
  return (
    <Panel title="Statements" icon="download" id="statements">
      <p className="mb-4 text-sm text-zinc-600">
        One statement per financial year (1 July to 30 June), for your records or your accountant.
      </p>
      <ul className="divide-y divide-zinc-200 rounded-xl ring-1 ring-zinc-200">
        {years.map((y) => (
          <li key={y.start} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="font-medium text-zinc-900">
              {y.label} <span className="font-normal text-zinc-500">· {longDate(y.from)} to {longDate(y.to)}</span>
            </span>
            <span className="flex gap-4 text-sm">
              <Link href={`/host/payments/statement?fy=${y.start}`} className="font-medium text-brand-700 underline">
                View or print<span className="sr-only"> {y.label} statement</span>
              </Link>
              <a href={`/host/payments/statement/download?fy=${y.start}`} className="font-medium text-brand-700 underline">
                Download spreadsheet (CSV)<span className="sr-only"> for {y.label}</span>
              </a>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`py-2 font-semibold ${i === head.length - 1 && h === "Amount" ? "text-right" : "pr-4"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ icon, title, children }: { icon: "wallet" | "receipt"; title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center">
      <Icon name={icon} className="mx-auto size-7 text-zinc-400" />
      <p className="mt-2 font-medium text-zinc-900">{title}</p>
      <p className="mx-auto max-w-md text-sm text-zinc-600">{children}</p>
    </div>
  );
}
