import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/form";
import { isPublicLaunch } from "@/lib/public-site";
import { getCurrentUser } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Email Confirmation · StudyNest" };

// Where the confirmation link lands. A good link signs the person in, so they go
// straight to their account; otherwise the link was expired or already used.
export default function EmailConfirmedPage({ searchParams }: PageProps<"/email-confirmed">) {
  return (
    <AuthCard title="Confirm Your Email">
      <Suspense fallback={<p className="text-sm text-zinc-600">Checking…</p>}>
        <Outcome searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function Outcome({ searchParams }: Pick<PageProps<"/email-confirmed">, "searchParams">) {
  // On the public site before login opens (D-079) nobody is signed in there, so the
  // result comes from the link itself: Better Auth adds ?error= when it fails.
  if (isPublicLaunch()) {
    if ((await searchParams).error) {
      return (
        <Alert>
          That link has expired or was already used. <a className="font-medium text-brand-700 underline" href="/contact">Contact us</a> and
          we&apos;ll help you finish setting up your account.
        </Alert>
      );
    }
    return (
      <p className="text-zinc-700">
        Thanks for confirming your email. Your account is ready. Sign-in opens when the full StudyNest app launches, and we&apos;ll email you when it does.
      </p>
    );
  }
  if (await getCurrentUser()) redirect("/account");
  return (
    <Alert>
      That link has expired or was already used. <a className="font-medium text-brand-700 underline" href="/sign-in">Sign in</a> and we&apos;ll send you a new
      one if your email still needs confirming.
    </Alert>
  );
}
