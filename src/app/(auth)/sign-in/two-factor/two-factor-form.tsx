"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

export function TwoFactorForm() {
  const router = useRouter();
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    setPending(true);
    setError("");
    const { error } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code });
    if (error) {
      setPending(false);
      setError(
        error.status === 401
          ? "Your sign-in took too long. Please sign in again."
          : authErrorMessage({ ...error, code: error.code ?? "INVALID_CODE" }),
      );
      return;
    }
    router.replace("/account");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit}>
      {error && <Alert>{error}</Alert>}
      <p className="mb-4 text-sm text-zinc-600">
        {useBackup
          ? "Enter one of the backup codes you saved when you set up your authenticator app. Each code works once."
          : "Open your authenticator app and enter the 6-digit code for StudyNest."}
      </p>
      <Field
        key={useBackup ? "backup" : "totp"}
        label={useBackup ? "Backup code" : "6-digit code"}
        name="code"
        autoComplete="one-time-code"
        inputMode={useBackup ? "text" : "numeric"}
        required
        autoFocus
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      <button type="button" className="mt-4 text-sm font-medium text-brand-700 underline" onClick={() => setUseBackup(!useBackup)}>
        {useBackup ? "Use my authenticator app instead" : "I can't use my authenticator app"}
      </button>
    </form>
  );
}
