"use client";
// Name, email and password forms on the account page (D-032).
import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/form";
import { saveBillingAction, cancelDeletionAction, changeEmailAction, changeNameAction, changePasswordAction, requestDeletionAction, type AccountState } from "./actions";

function Outcome({ state }: { state: AccountState }) {
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (state?.ok) return <Alert tone="info">{state.ok}</Alert>;
  return null;
}

function Section({ title, summary, children, open }: { title: string; summary: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="group py-3" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-brand-600">
        <span>
          <span className="block font-medium text-zinc-900">{title}</span>
          <span translate="no" className="block text-sm text-zinc-600">{summary}</span>
        </span>
        <span className="text-sm font-medium text-brand-700 group-open:hidden">Change</span>
        <span className="hidden text-sm font-medium text-brand-700 group-open:inline">Close</span>
      </summary>
      <div className="mt-3 max-w-md">{children}</div>
    </details>
  );
}

export function NameForm({ name, locked }: { name: string; locked: boolean }) {
  const [state, action, pending] = useActionState(changeNameAction, null);
  if (locked) {
    return (
      <div className="py-3">
        <p className="font-medium text-zinc-900">Name</p>
        <p className="text-sm text-zinc-600">{name}. It was checked against your ID, so contact us if it needs to change.</p>
      </div>
    );
  }
  return (
    <Section title="Name" summary={name} open={Boolean(state?.error)}>
      <form action={action} key={state?.attempt}>
        <Outcome state={state} />
        <Field label="Full name" name="name" autoComplete="name" defaultValue={name} required maxLength={100} />
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save Name"}</Button>
      </form>
    </Section>
  );
}

export function EmailForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changeEmailAction, null);
  return (
    <Section title="Email" summary={email} open={Boolean(state)}>
      <form action={action} key={state?.attempt}>
        <Outcome state={state} />
        {!state?.ok && (
          <>
            <p className="mb-3 text-sm text-zinc-600">For your safety we first email your current address to approve the change, then the new one to confirm it.</p>
            <Field label="New email" name="email" type="email" autoComplete="email" required />
            <Field label="Your password" name="password" type="password" autoComplete="current-password" required />
            <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Change Email"}</Button>
          </>
        )}
      </form>
    </Section>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <Section title="Password" summary="Change it any time. Other devices are signed out." open={Boolean(state)}>
      <form action={action} key={state?.attempt}>
        <Outcome state={state} />
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} hint="At least 12 characters. A short sentence is easy to remember." />
        <Field label="New password again" name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
        <Button type="submit" disabled={pending}>{pending ? "Changing…" : "Change Password"}</Button>
      </form>
    </Section>
  );
}

export function DeleteAccount({ requestedOn }: { requestedOn: string | null }) {
  const [asked, ask, asking] = useActionState(requestDeletionAction, null);
  const [cancelled, cancel, cancelling] = useActionState(cancelDeletionAction, null);
  if (requestedOn) {
    return (
      <form action={cancel}>
        <Outcome state={asked ?? cancelled} />
        <p className="mb-3 text-sm text-zinc-600">You asked for your account to be deleted on {requestedOn}. Our team will do it within 30 days of that date and email you.</p>
        <button type="submit" disabled={cancelling} className="rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 disabled:opacity-50">
          {cancelling ? "Cancelling…" : "Cancel and Keep My Account"}
        </button>
      </form>
    );
  }
  return (
    <>
      <Outcome state={cancelled} />
      <details className="group" open={Boolean(asked?.error)}>
        <summary className="cursor-pointer list-none text-sm font-semibold text-red-700 hover:underline">Delete my account…</summary>
        <form action={ask} key={asked?.attempt} className="mt-4 max-w-md">
          <Outcome state={asked} />
          <div className="mb-4 space-y-2 text-sm text-zinc-700">
            <p><strong>What we delete:</strong> your name, email, phone, password and sign-in methods, profiles, photos, documents and check results, saved rooms, bank and payout details, and rooms or applications that never became a booking.</p>
            <p><strong>What we keep, with your name removed:</strong> bookings, payments, receipts, signed agreements, reviews and messages, for 7 years. The law needs these for tax, and the other person needs their records.</p>
            <p>Open bookings need to finish or be cancelled first. Our team does it within 30 days.</p>
          </div>
          <label className="mb-4 block">
            <span className="mb-1 block text-sm font-medium">Why are you leaving? (optional)</span>
            <textarea name="reason" maxLength={1000} rows={2} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base" />
          </label>
          <Field label="Your password" name="password" type="password" autoComplete="current-password" required />
          <label className="mb-4 flex items-start gap-2 text-sm">
            <input type="checkbox" name="understand" required className="mt-0.5 size-4" />
            <span>I understand my account can&apos;t be brought back once it&apos;s deleted.</span>
          </label>
          <button type="submit" disabled={asking} className="rounded-full bg-red-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
            {asking ? "Sending…" : "Ask to Delete My Account"}
          </button>
        </form>
      </details>
    </>
  );
}

/** Name, ABN and address printed on receipts and invoices (D-062). */
export function BillingForm({ legalName, address, abnText }: { legalName: string | null; address: string | null; abnText: string | null }) {
  const [state, action, pending] = useActionState(saveBillingAction, null);
  const summary = [legalName, abnText && `ABN ${abnText}`].filter(Boolean).join(" · ") || "Not set. Receipts show your account name.";
  return (
    <Section title="Invoice Details" summary={summary} open={Boolean(state)}>
      <form action={action} key={state?.attempt}>
        <Outcome state={state} />
        <p className="mb-3 text-sm text-zinc-600">Optional. Add these if you host as a business or an organisation, or your accountant needs them. They print on every new receipt and invoice.</p>
        <Field label="Name on invoices (business or legal name)" name="legalName" autoComplete="organization" defaultValue={legalName ?? ""} maxLength={120} />
        <Field label="ABN" name="abn" inputMode="numeric" defaultValue={abnText ?? ""} maxLength={14} hint="11 digits. We check it with the ATO formula." />
        <Field label="Billing address" name="address" autoComplete="street-address" defaultValue={address ?? ""} maxLength={200} hint="Shown only on your own documents." />
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save Invoice Details"}</Button>
      </form>
    </Section>
  );
}
