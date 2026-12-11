"use client";
// The second sign-in step. Offers each way the person turned on: authenticator app,
// a code by text, a code by email, or a backup code (D-030).
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

type Methods = { app: boolean; email: string | null; sms: string | null };
type Mode = "app" | "sms" | "email" | "backup";

const CHANNEL_HEADER = "x-studynest-code-channel";

export function TwoFactorForm() {
  const router = useRouter();
  const [methods, setMethods] = useState<Methods | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch("/api/auth/two-factor/methods", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("expired");
        const m = (await res.json()) as Methods;
        setMethods(m);
        setMode(m.app ? "app" : m.sms ? "sms" : m.email ? "email" : "backup");
      })
      .catch(() => setError("Your sign-in took too long. Please sign in again."));
  }, []);

  async function sendCode(channel: "sms" | "email") {
    setPending(true);
    setError("");
    const { error } = await authClient.twoFactor.sendOtp({}, { headers: { [CHANNEL_HEADER]: channel } });
    setPending(false);
    if (error) return setError(error.status === 401 ? "Your sign-in took too long. Please sign in again." : authErrorMessage(error));
    setSentTo(channel === "sms" ? methods!.sms! : methods!.email!);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code")).trim();
    setPending(true);
    setError("");
    const { error } =
      mode === "backup"
        ? await authClient.twoFactor.verifyBackupCode({ code })
        : mode === "app"
          ? await authClient.twoFactor.verifyTotp({ code })
          : await authClient.twoFactor.verifyOtp({ code });
    if (error) {
      setPending(false);
      setError(
        error.status === 401 && !error.code
          ? "Your sign-in took too long. Please sign in again."
          : authErrorMessage({ ...error, code: error.code ?? "INVALID_CODE" }),
      );
      return;
    }
    router.replace("/account");
    router.refresh();
  }

  function choose(next: Mode) {
    setMode(next);
    setSentTo("");
    setError("");
  }

  if (!methods || !mode) {
    return error ? (
      <>
        <Alert>{error}</Alert>
        <a href="/sign-in" className="text-sm font-medium text-brand-700 underline">Back to sign in</a>
      </>
    ) : (
      <p className="text-sm text-zinc-600" role="status">Loading…</p>
    );
  }

  const needsSend = (mode === "sms" || mode === "email") && !sentTo;
  const intro = {
    app: "Open your authenticator app and enter the 6-digit code for StudyNest.",
    sms: sentTo ? `We texted a code to ${sentTo}. It expires in 5 minutes.` : `We'll text a code to ${methods.sms}.`,
    email: sentTo ? `We emailed a code to ${sentTo}. It expires in 5 minutes.` : `We'll email a code to ${methods.email}.`,
    backup: "Enter one of the backup codes you saved when you set up your authenticator app. Each code works once.",
  }[mode];

  const others: { mode: Mode; label: string }[] = [
    ...(methods.app && mode !== "app" ? [{ mode: "app" as const, label: "Use my authenticator app" }] : []),
    ...(methods.sms && mode !== "sms" ? [{ mode: "sms" as const, label: "Text me a code instead" }] : []),
    ...(methods.email && mode !== "email" ? [{ mode: "email" as const, label: "Email me a code instead" }] : []),
    ...(methods.app && mode !== "backup" ? [{ mode: "backup" as const, label: "Use a backup code" }] : []),
  ];

  return (
    <div>
      {error && <Alert>{error}</Alert>}
      <p className="mb-4 text-sm text-zinc-600">{intro}</p>
      {needsSend ? (
        <Button type="button" disabled={pending} onClick={() => sendCode(mode as "sms" | "email")}>
          {pending ? "Sending…" : mode === "sms" ? "Text me a code" : "Email me a code"}
        </Button>
      ) : (
        <form onSubmit={onSubmit}>
          <Field
            key={mode}
            label={mode === "backup" ? "Backup code" : "6-digit code"}
            name="code"
            autoComplete="one-time-code"
            inputMode={mode === "backup" ? "text" : "numeric"}
            required
            autoFocus
          />
          <Button type="submit" disabled={pending}>
            {pending ? "Checking…" : "Continue"}
          </Button>
          {(mode === "sms" || mode === "email") && (
            <button type="button" className="mt-3 block text-sm font-medium text-brand-700 underline" onClick={() => sendCode(mode)} disabled={pending}>
              Send a new code
            </button>
          )}
        </form>
      )}
      {others.length > 0 && (
        <div className="mt-6 border-t border-zinc-200 pt-4">
          <p className="mb-2 text-sm text-zinc-500">Other ways to sign in</p>
          <ul className="space-y-2">
            {others.map((o) => (
              <li key={o.mode}>
                <button type="button" className="text-sm font-medium text-brand-700 underline" onClick={() => choose(o.mode)}>
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
