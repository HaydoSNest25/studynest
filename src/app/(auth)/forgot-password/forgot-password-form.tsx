"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { Captcha } from "@/components/captcha";
import { authClient } from "@/modules/auth/client";
import { CAPTCHA_FIELD, CAPTCHA_HEADER } from "@/modules/security/captcha";
import { authErrorMessage } from "@/modules/auth/messages";

export function ForgotPasswordForm() {
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const captcha = { headers: { [CAPTCHA_HEADER]: String(form.get(CAPTCHA_FIELD) ?? "") } };
    setPending(true);
    setError("");
    const { error } = await authClient.requestPasswordReset({
      email: String(form.get("email")),
      redirectTo: "/reset-password",
    }, captcha);
    setPending(false);
    setAttempt((n) => n + 1); // each CAPTCHA answer works once
    if (error) setError(authErrorMessage(error));
    else setSent(true);
  }

  if (sent) {
    // Same message whether or not the account exists, so this page can't be used
    // to find out who has an account.
    return <Alert tone="info">If that email has a StudyNest account, we&apos;ve sent a reset link. It works for 1 hour.</Alert>;
  }
  return (
    <form onSubmit={onSubmit}>
      {error && <Alert>{error}</Alert>}
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Captcha action="password_reset" attempt={attempt} />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Email me a reset link"}
      </Button>
    </form>
  );
}
