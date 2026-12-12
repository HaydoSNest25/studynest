"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

export function ResetPasswordForm() {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The emailed link lands here as /reset-password?token=...
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token || params.get("error")) {
      setError(authErrorMessage({ code: "INVALID_TOKEN" }));
      return;
    }
    setPending(true);
    setError("");
    const { error } = await authClient.resetPassword({
      token,
      newPassword: String(new FormData(event.currentTarget).get("password")),
    });
    setPending(false);
    if (error) setError(authErrorMessage(error));
    else setDone(true);
  }

  if (done) {
    return (
      <Alert tone="info">
        Your password has been changed and you&apos;ve been signed out everywhere. <a className="font-medium text-brand-700 underline" href="/sign-in">Sign in</a> with
        your new password.
      </Alert>
    );
  }
  return (
    <form onSubmit={onSubmit}>
      {error && (
        <Alert>
          {error} <a className="font-medium text-brand-700 underline" href="/forgot-password">Request a new link</a>
        </Alert>
      )}
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
        hint="At least 12 characters."
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save New Password"}
      </Button>
    </form>
  );
}
