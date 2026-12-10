"use client";
import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/form";
import { authClient } from "@/modules/auth/client";
import { authErrorMessage } from "@/modules/auth/messages";

type Setup = { qrSvg: string; key: string; backupCodes: string[] };

export function TwoFactorSettings({ enabled, required }: { enabled: boolean; required: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const { data, error } = await authClient.twoFactor.enable({
      password: String(new FormData(event.currentTarget).get("password")),
    });
    setPending(false);
    if (error || !data || data.method !== "totp") return setError(authErrorMessage(error ?? {}));
    const key = new URL(data.totpURI).searchParams.get("secret") ?? "";
    const qrSvg = await QRCode.toString(data.totpURI, { type: "svg", margin: 1 });
    setSetup({ qrSvg, key, backupCodes: data.backupCodes });
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const { error } = await authClient.twoFactor.verifyTotp({
      code: String(new FormData(event.currentTarget).get("code")).trim(),
    });
    setPending(false);
    if (error) return setError(authErrorMessage({ ...error, code: error.code ?? "INVALID_CODE" }));
    router.replace("/account");
    router.refresh();
  }

  async function turnOff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const { error } = await authClient.twoFactor.disable({
      password: String(new FormData(event.currentTarget).get("password")),
    });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    router.refresh();
  }

  if (enabled) {
    return (
      <>
        <Alert tone="info">Your authenticator app is on.</Alert>
        {!required && (
          <form onSubmit={turnOff}>
            {error && <Alert>{error}</Alert>}
            <Field label="Password (to turn it off)" name="password" type="password" autoComplete="current-password" required />
            <Button type="submit" disabled={pending}>
              Turn off authenticator app
            </Button>
          </form>
        )}
      </>
    );
  }

  if (setup) {
    return (
      <form onSubmit={confirm}>
        {error && <Alert>{error}</Alert>}
        <p className="mb-2 text-sm font-medium">1. Scan this code with your authenticator app</p>
        {/* SVG generated locally from the setup link; nothing is sent to a third party. */}
        <div className="mb-2 w-48" dangerouslySetInnerHTML={{ __html: setup.qrSvg }} />
        <p className="mb-4 text-xs text-zinc-500">
          Can&apos;t scan? Type this key instead: <code className="break-all">{setup.key}</code>
        </p>
        <p className="mb-2 text-sm font-medium">2. Save these backup codes somewhere safe</p>
        <p className="mb-2 text-xs text-zinc-500">
          Each one lets you in once if you lose your phone. They won&apos;t be shown again.
        </p>
        <ul className="mb-4 grid grid-cols-2 gap-1 font-mono text-sm">
          {setup.backupCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="mb-2 text-sm font-medium">3. Enter the 6-digit code from the app</p>
        <Field label="6-digit code" name="code" autoComplete="one-time-code" inputMode="numeric" required />
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Turn on"}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={start}>
      {error && <Alert>{error}</Alert>}
      <Field label="Your password" name="password" type="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending}>
        {pending ? "Starting…" : "Set up authenticator app"}
      </Button>
    </form>
  );
}
