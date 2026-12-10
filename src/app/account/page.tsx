import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/form";
import { requireUser } from "@/modules/auth/server";
import type { Role } from "@/modules/auth/roles";
import { SignOutButtons } from "./sign-out-buttons";

export const metadata: Metadata = { title: "Your account · StudyNest" };

const roleNames: Record<Role, string> = { student: "Student", host: "Host", staff: "Staff", admin: "Administrator" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <AuthCard title="Your account">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading…</p>}>
        <Details searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function Details({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const user = await requireUser();
  const { denied } = await searchParams;
  return (
    <>
      {denied && <Alert>You don&apos;t have access to that page.</Alert>}
      <dl className="mb-6 space-y-3 text-base">
        <div>
          <dt className="text-sm text-zinc-500">Name</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt className="text-sm text-zinc-500">Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt className="text-sm text-zinc-500">Account type</dt>
          <dd>{user.roles.length ? user.roles.map((r) => roleNames[r]).join(", ") : "Not set yet. Contact StudyNest."}</dd>
        </div>
        <div>
          <dt className="text-sm text-zinc-500">Authenticator app</dt>
          <dd>
            {user.twoFactorEnabled ? "On" : "Off"} ·{" "}
            <a className="font-medium text-brand-700 underline" href="/account/security">
              {user.twoFactorEnabled ? "Manage" : "Set up"}
            </a>
          </dd>
        </div>
      </dl>
      {user.roles.includes("host") && (
        <p className="mb-4">
          <Link className="font-medium text-brand-700 underline" href="/host">Go to your hosting</Link>
        </p>
      )}
      {user.roles.some((r) => r === "staff" || r === "admin") && (
        <p className="mb-6">
          <a className="font-medium text-brand-700 underline" href="/admin">Open the admin area</a>
        </p>
      )}
      <SignOutButtons />
    </>
  );
}
