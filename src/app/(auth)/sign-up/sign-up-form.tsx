"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

export function SignUpForm() {
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    setPending(true);
    setError("");
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: "/email-confirmed",
      // Read by the server's sign-up hook; only "student" or "host" are accepted.
      ...{ accountType: String(form.get("accountType")) },
    });
    setPending(false);
    if (error) setError(authErrorMessage(error));
    else setSentTo(email);
  }

  if (sentTo) {
    return (
      <Alert tone="info">
        Check your inbox. If {sentTo} can be used for a new account, we&apos;ve sent a link to confirm it. The link
        works for 1 hour.
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate={false}>
      {error && <Alert>{error}</Alert>}
      <fieldset className="mb-4">
        <legend className="mb-1 text-sm font-medium">I am</legend>
        <label className="mr-6 text-base">
          <input type="radio" name="accountType" value="student" defaultChecked className="mr-2" />a student
        </label>
        <label className="text-base">
          <input type="radio" name="accountType" value="host" className="mr-2" />a host with a room
        </label>
      </fieldset>
      <Field label="Full name" name="name" autoComplete="name" required maxLength={100} />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
        hint="At least 12 characters. A short sentence is easy to remember."
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
