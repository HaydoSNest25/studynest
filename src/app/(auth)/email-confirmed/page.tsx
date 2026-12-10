import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/form";
import { getCurrentUser } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Email confirmation · StudyNest" };

// Where the confirmation link lands. A good link signs the person in, so they go
// straight to their account; otherwise the link was expired or already used.
export default function EmailConfirmedPage() {
  return (
    <AuthCard title="Confirm your email">
      <Suspense fallback={<p className="text-sm text-zinc-600">Checking…</p>}>
        <Outcome />
      </Suspense>
    </AuthCard>
  );
}

async function Outcome() {
  if (await getCurrentUser()) redirect("/account");
  return (
    <Alert>
      That link has expired or was already used. <a className="font-medium text-brand-700 underline" href="/sign-in">Sign in</a> and we&apos;ll send you a new
      one if your email still needs confirming.
    </Alert>
  );
}
