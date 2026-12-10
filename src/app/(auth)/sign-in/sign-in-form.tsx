"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

export function SignInForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    // If the account uses an authenticator app, the client moves to /sign-in/two-factor.
    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
      callbackURL: "/email-confirmed",
    });
    if (error) {
      setPending(false);
      setError(authErrorMessage(error));
      return;
    }
    if (data && !("twoFactorRedirect" in data && data.twoFactorRedirect)) router.replace("/account");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit}>
      {error && <Alert>{error}</Alert>}
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
