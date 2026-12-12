// The host's card or direct debit for StudyNest's fees (D-064). Stripe holds the details.
import { Panel } from "@/components/app/app-shell";
import { AUTO_CHARGE_CONSENT, type BillingMethod } from "@/modules/billing/methods";
import { isActive } from "@/modules/billing/active";
import { startBillingSetupAction } from "./actions";

const expiry = (yyyymm: string) => {
  const [y, m] = yyyymm.split("-");
  return `${m}/${y!.slice(2)}`;
};

export function BillingMethodPanel({ method, on }: { method: BillingMethod | null; on: boolean }) {
  if (!on) return null;
  const active = isActive(method);
  return (
    <Panel title="Card or Direct Debit for StudyNest Fees" icon="wallet" id="billing-method">
      {active ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-brand-50/60 p-4 ring-1 ring-brand-100">
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-emerald-800 ring-1 ring-inset ring-emerald-600/30">Active</span>
          <span className="font-semibold">{method!.label}</span>
          {method!.expires && <span className="text-sm text-zinc-600">Expires {expiry(method!.expires)}</span>}
        </div>
      ) : (
        <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          {method?.paymentMethodId ? "Your saved card has expired. " : ""}
          Every host needs a card or bank account (direct debit) on file before sending a room for review.
        </p>
      )}
      <p className="mb-4 text-sm text-zinc-700">
        We charge it automatically for StudyNest fees and charges, such as fee invoices on their due date and featured rooms. You get a receipt each
        time. Stripe stores the details securely; StudyNest never sees your full card or account number.
      </p>
      <form action={startBillingSetupAction} className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" required className="mt-1 size-4 accent-brand-600" />
          <span>{AUTO_CHARGE_CONSENT}</span>
        </label>
        <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover">
          {active ? "Replace Card or Bank Account" : "Add Card or Direct Debit"}
        </button>
      </form>
    </Panel>
  );
}
