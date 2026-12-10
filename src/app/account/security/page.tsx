import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { needsTwoFactor } from "@/modules/auth/roles";
import { requireUser } from "@/modules/auth/server";
import { TwoFactorSettings } from "./two-factor-settings";

export const metadata: Metadata = { title: "Authenticator app · StudyNest" };

export default function SecurityPage() {
  return (
    <>
      <Link href="/account" className="text-sm font-medium text-brand-700 hover:underline">← Your account</Link>
      <div className="mt-3" />
      <PageHeader title="Authenticator app" intro="A second step at sign-in that keeps your account safe even if your password leaks." />
      <Panel icon="shield">
        <Suspense fallback={<p className="text-sm text-zinc-600">Loading…</p>}>
          <Settings />
        </Suspense>
      </Panel>
    </>
  );
}

async function Settings() {
  const user = await requireUser({ allowMissingTwoFactor: true });
  const required = needsTwoFactor(user.roles);
  return (
    <>
      {required && !user.twoFactorEnabled && (
        <Alert>Staff and administrator accounts must use an authenticator app. Please set one up to continue.</Alert>
      )}
      <p className="mb-4 text-sm text-zinc-600">
        An authenticator app (such as Google Authenticator, Microsoft Authenticator or 1Password) gives you a new 6-digit
        code every 30 seconds. With it on, someone who learns your password still can&apos;t sign in.
      </p>
      <TwoFactorSettings enabled={user.twoFactorEnabled} required={required} />
    </>
  );
}
