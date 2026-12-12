import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { needsTwoFactor } from "@/modules/auth/roles";
import { requireUser } from "@/modules/auth/server";
import { TwoFactorSettings } from "./two-factor-settings";
import { EmailCodes, TextCodes } from "./other-steps";
import { getDb } from "@/db";
import { maskEmail, methodsFor } from "@/modules/auth/second-step";
import { smsSender } from "@/modules/sms/server";
import { BrandLoader } from "@/components/brand-loader";

export const metadata: Metadata = { title: "Sign-In Security · StudyNest" };

export default function SecurityPage() {
  return (
    <>
      <Link href="/account" className="text-sm font-medium text-brand-700 hover:underline">← Your account</Link>
      <div className="mt-3" />
      <PageHeader title="Sign-In Security" intro="A second step at sign-in keeps your account safe even if your password leaks. Turn on one or more." />
      <Suspense fallback={<BrandLoader />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const user = await requireUser({ allowMissingTwoFactor: true });
  const required = needsTwoFactor(user.roles);
  const m = await methodsFor(getDb(), user.id);
  const smsReady = Boolean(smsSender());
  return (
    <div className="space-y-6">
      {required && !user.hasAuthenticator && (
        <Alert>Staff and administrator accounts must use an authenticator app. Please set one up to continue.</Alert>
      )}
      <Panel icon="shield" title="Authenticator App (Safest)" id="app">
        <p className="mb-4 text-sm text-zinc-600">
          An authenticator app (such as Google Authenticator, Microsoft Authenticator or 1Password) gives you a new 6-digit
          code every 30 seconds. With it on, someone who learns your password still can&apos;t sign in.
        </p>
        <TwoFactorSettings enabled={user.hasAuthenticator} required={required} />
      </Panel>
      <Panel icon="message" title="Text Message Codes" id="sms">
        <TextCodes ready={smsReady} on={Boolean(m.sms)} phone={m.sms} />
      </Panel>
      <Panel icon="inbox" title="Email Codes" id="email">
        <EmailCodes on={Boolean(m.email)} email={maskEmail(user.email)} />
      </Panel>
    </div>
  );
}
