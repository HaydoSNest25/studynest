"use client";
// Name, email and password forms on the account page (D-032).
import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/form";
import { changeEmailAction, changeNameAction, changePasswordAction, type AccountState } from "./actions";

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
          <span className="block text-sm text-zinc-600">{summary}</span>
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
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save name"}</Button>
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
            <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Change email"}</Button>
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
        <Button type="submit" disabled={pending}>{pending ? "Changing…" : "Change password"}</Button>
      </form>
    </Section>
  );
}
