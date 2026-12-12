import type { Metadata } from "next";
import { Greeting } from "@/components/app/greeting";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { requireUser } from "@/modules/auth/server";
import { getDb } from "@/db";
import { accountNumberOf } from "@/modules/accounts/accounts";
import type { Role } from "@/modules/auth/roles";
import { SignOutButtons } from "./sign-out-buttons";
import { setRemindersAction } from "./actions";
import { BillingForm, DeleteAccount, EmailForm, NameForm, PasswordForm } from "./account-forms";
import { getBillingDetails } from "@/modules/billing/billing";
import { formatAbn } from "@/lib/company";
import { openRequestFor } from "@/modules/accounts/deletion";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { nameLocked } from "@/modules/auth/account";
import { BrandLoader } from "@/components/brand-loader";

export const metadata: Metadata = { title: "Your account · StudyNest" };

const roleNames: Record<Role, string> = { student: "Student", host: "Host", staff: "Staff", admin: "Administrator", owner: "Owner" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Details searchParams={searchParams} />
    </Suspense>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-6">
      <dt className="w-40 shrink-0 text-sm text-zinc-500">{label}</dt>
      <dd className="min-w-0 break-words text-zinc-900">{children}</dd>
    </div>
  );
}

function Shortcut({ href, icon, title, text }: { href: string; icon: "home" | "grid" | "user"; title: string; text: string }) {
  return (
    <Link href={href} className="group flex items-center gap-4 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm transition hover:border-brand-300 hover:shadow">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
        <Icon name={icon} className="size-6" />
      </span>
      <span className="flex-1">
        <span className="block font-semibold text-zinc-900">{title}</span>
        <span className="text-sm text-zinc-600">{text}</span>
      </span>
      <Icon name="chevron" className="size-5 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
    </Link>
  );
}

async function Details({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const user = await requireUser();
  const { denied, email: emailChanged } = await searchParams;
  const [locked, deletion, [prefs], billing] = await Promise.all([
    nameLocked(getDb(), user.id),
    openRequestFor(getDb(), user.id),
    getDb().select({ reminders: users.emailReminders }).from(users).where(eq(users.id, user.id)),
    getBillingDetails(getDb(), user.id),
  ]);
  const requestedOn = deletion ? new Intl.DateTimeFormat("en-AU", { dateStyle: "long", timeZone: "Australia/Sydney" }).format(deletion.requestedAt) : null;
  const first = user.name.split(" ")[0];
  const accountNumber = await accountNumberOf(getDb(), user.id);
  return (
    <>
      <PageHeader title={<Greeting name={first} />} intro="Your account details and security." />
      {denied && <Alert>You don&apos;t have access to that page.</Alert>}
      {emailChanged && <div className="mb-6"><Alert tone="info">Your email address is updated. Use it next time you sign in.</Alert></div>}

      {(user.roles.includes("host") || user.roles.includes("student") || user.roles.some((r) => r === "staff" || r === "admin")) && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          {user.roles.includes("student") && (
            <Shortcut href="/student" icon="user" title="Your student profile" text="Tell hosts about you and what you're looking for." />
          )}
          {user.roles.includes("host") && (
            <Shortcut href="/host" icon="home" title="Your hosting" text="Your details, rooms, messages and payouts." />
          )}
          {user.roles.some((r) => r === "staff" || r === "admin") && (
            <Shortcut href="/admin" icon="grid" title="Admin area" text="Review hosts and listings, answer messages." />
          )}
        </div>
      )}

      <Panel title="Account" icon="grid" className="mb-6">
        <dl className="divide-y divide-zinc-100">
          <Row label="Account number">{accountNumber} <span className="text-sm text-zinc-500">(quote this when you contact StudyNest)</span></Row>
          <Row label="Account type">{user.roles.length ? user.roles.map((r) => roleNames[r]).join(", ") : "Not set yet. Contact StudyNest."}</Row>
        </dl>
      </Panel>

      <Panel title="Your details" icon="user" className="mb-6" id="your-details">
        <div className="divide-y divide-zinc-100">
          <NameForm name={user.name} locked={locked} />
          <EmailForm email={user.email} />
          <PasswordForm />
          <BillingForm legalName={billing.legalName} abnText={billing.abn ? formatAbn(billing.abn) : null} address={billing.address} />
        </div>
      </Panel>

      <Panel title="Gender and pronouns" icon="users" className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-sm text-zinc-600">
            Optional. Pronouns show next to your name. Gender is never shown to anyone; it only decides which same-gender homes you can see.
            {user.roles.includes("host") && " Hosts also choose who can live in their home here."}
          </p>
          <Link href="/account/gender" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Edit</Link>
        </div>
      </Panel>

      <Panel title="Security" icon="shield" className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-medium text-zinc-900">
              Second sign-in step{" "}
              <span className={`ml-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${user.twoFactorEnabled ? "bg-brand-100 text-brand-800" : "bg-amber-100 text-amber-900"}`}>
                {user.twoFactorEnabled ? "On" : "Off"}
              </span>
            </p>
            <p className="mt-1 text-sm text-zinc-600">
              {user.twoFactorEnabled
                ? "A code from your authenticator app, a text or an email is needed to sign in."
                : "Recommended: stops anyone who learns your password from signing in. Use an app, text messages or email."}
            </p>
          </div>
          <Link href="/account/security" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
            {user.twoFactorEnabled ? "Manage" : "Set Up"}
          </Link>
        </div>
      </Panel>

      <Panel title="Emails" icon="inbox" className="mb-6" id="emails">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-medium text-zinc-900">
              Reminders{" "}
              <span className={`ml-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${prefs?.reminders ? "bg-brand-100 text-brand-800" : "bg-zinc-100 text-zinc-700"}`}>{prefs?.reminders ? "On" : "Off"}</span>
            </p>
            <p className="mt-1 text-sm text-zinc-600">Rent coming up or overdue, and offers about to expire. Messages, offers, payments and security emails always come.</p>
          </div>
          <form action={setRemindersAction}>
            <input type="hidden" name="on" value={prefs?.reminders ? "no" : "yes"} />
            <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              {prefs?.reminders ? "Turn Off Reminders" : "Turn On Reminders"}
            </button>
          </form>
        </div>
      </Panel>

      <Panel title="Your data" icon="sparkle" className="mb-6">
        <p className="mb-4 text-sm text-zinc-600">
          You own your data. Download a copy of everything StudyNest holds about you: your details, listings, checks and messages.
        </p>
        <a href="/account/my-data" download className="inline-block rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
          Download My Data
        </a>
      </Panel>

      <Panel title="Delete your account" icon="trash" className="mb-6" id="delete">
        <DeleteAccount requestedOn={requestedOn} />
      </Panel>

      <Panel title="Sign out" icon="logout">
        <p className="mb-4 text-sm text-zinc-600">Lost a phone or used a shared computer? Sign out everywhere to be safe.</p>
        <SignOutButtons />
      </Panel>
    </>
  );
}
