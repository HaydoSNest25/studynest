"use client";
// Email and text-message codes, and removing an authenticator app (D-030).
import { useActionState } from "react";
import { Alert, Button, Field, SecondaryButton } from "@/components/form";
import { appOffAction, confirmPhoneAction, emailCodesAction, sendPhoneCodeAction, smsOffAction, type StepState } from "./actions";

function Outcome({ state }: { state: StepState }) {
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (state?.ok) return <Alert tone="info">{state.ok}</Alert>;
  return null;
}

const password = <Field label="Your password" name="password" type="password" autoComplete="current-password" required />;

export function EmailCodes({ on, email }: { on: boolean; email: string }) {
  const [state, action, pending] = useActionState(emailCodesAction, null);
  return (
    <form action={action} key={state?.attempt}>
      <Outcome state={state} />
      <p className="mb-3 text-sm text-zinc-600">
        {on ? <>Codes go to <span translate="no">{email}</span>.</> : <>We email a 6-digit code to <span translate="no">{email}</span> each time you sign in. Handy, but an app or text is safer if someone could get into your email.</>}
      </p>
      <input type="hidden" name="on" value={on ? "no" : "yes"} />
      {password}
      {on ? (
        <SecondaryButton type="submit" disabled={pending}>Turn Off Email Codes</SecondaryButton>
      ) : (
        <Button type="submit" disabled={pending}>{pending ? "Turning On…" : "Turn On Email Codes"}</Button>
      )}
    </form>
  );
}

export function TextCodes({ ready, on, phone }: { ready: boolean; on: boolean; phone: string | null }) {
  const [sent, send, sending] = useActionState(sendPhoneCodeAction, null);
  const [confirmed, confirm, confirming] = useActionState(confirmPhoneAction, null);
  const [off, turnOff, turningOff] = useActionState(smsOffAction, null);
  if (!ready) return <p className="text-sm text-zinc-600">Text-message codes aren&apos;t available yet. Use the app or email for now.</p>;
  if (on) {
    return (
      <form action={turnOff}>
        <Outcome state={off ?? confirmed} />
        <p className="mb-3 text-sm text-zinc-600">Codes are texted to {phone}.</p>
        {password}
        <SecondaryButton type="submit" disabled={turningOff}>Turn Off Text Codes and Remove My Number</SecondaryButton>
      </form>
    );
  }
  if (sent?.phase === "code" && !sent.error) {
    return (
      <form action={confirm}>
        <Outcome state={confirmed} />
        <p className="mb-3 text-sm text-zinc-600">We texted a code to {sent.masked}. It expires in 10 minutes.</p>
        <Field label="Code from the text" name="code" autoComplete="one-time-code" inputMode="numeric" required />
        {password}
        <Button type="submit" disabled={confirming}>{confirming ? "Checking…" : "Confirm and Turn On"}</Button>
      </form>
    );
  }
  return (
    <form action={send}>
      <Outcome state={sent} />
      <p className="mb-3 text-sm text-zinc-600">We text a 6-digit code to your mobile each time you sign in. Australian mobiles only.</p>
      <Field label="Mobile number" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="0412 345 678" required />
      <Button type="submit" disabled={sending}>{sending ? "Sending…" : "Text Me a Code"}</Button>
    </form>
  );
}

export function RemoveApp() {
  const [state, action, pending] = useActionState(appOffAction, null);
  return (
    <form action={action}>
      <Outcome state={state} />
      {password}
      <SecondaryButton type="submit" disabled={pending}>Remove Authenticator App</SecondaryButton>
    </form>
  );
}
