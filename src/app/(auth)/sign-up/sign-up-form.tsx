"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { Captcha } from "@/components/captcha";
import { authClient } from "@/modules/auth/client";
import { CAPTCHA_FIELD, CAPTCHA_HEADER } from "@/modules/security/captcha";
import { authErrorMessage } from "@/modules/auth/messages";

export function SignUpForm() {
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const captcha = { headers: { [CAPTCHA_HEADER]: String(form.get(CAPTCHA_FIELD) ?? "") } };
    setPending(true);
    setError("");
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: "/email-confirmed",
      // Read by the server's sign-up hook; only "student" or "host" are accepted.
      ...{ accountType: String(form.get("accountType")) },
    }, captcha);
    setPending(false);
    setAttempt((n) => n + 1); // each CAPTCHA answer works once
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
      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-medium">I&apos;m signing up as a</legend>
        <div className="grid grid-cols-2 gap-3">
          {[
            { value: "student", label: "Student", hint: "I'm looking for a room" },
            { value: "host", label: "Host", hint: "I have a room to share" },
          ].map((o) => (
            <label key={o.value} className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-zinc-200 p-3 transition hover:border-brand-300 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600">
              <input type="radio" name="accountType" value={o.value} defaultChecked={o.value === "student"} className="mt-1 accent-brand-600" />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="block text-sm leading-snug text-zinc-600">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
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
      <Captcha action="sign_up" attempt={attempt} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating Account…" : "Create Account"}
      </Button>
    </form>
  );
}
