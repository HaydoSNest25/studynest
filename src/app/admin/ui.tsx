import Link from "next/link";
import type { ReactNode } from "react";

export const sydney = (d: Date, withTime = true) =>
  new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(d);

export function AdminPage({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Notice({ searchParams }: { searchParams: { ok?: string | string[]; error?: string | string[] } }) {
  const ok = typeof searchParams.ok === "string" ? searchParams.ok : undefined;
  const error = typeof searchParams.error === "string" ? searchParams.error : undefined;
  if (!ok && !error) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`mb-6 rounded-md border px-4 py-3 text-sm ${error ? "border-red-300 bg-red-50 text-red-900" : "border-brand-200 bg-brand-50 text-brand-900"}`}
    >
      {error ?? ok}
    </p>
  );
}

export function Badge({ tone = "grey", children }: { tone?: "grey" | "brand" | "amber" | "red"; children: ReactNode }) {
  const tones = {
    grey: "bg-zinc-100 text-zinc-700",
    brand: "bg-brand-100 text-brand-800",
    amber: "bg-amber-100 text-amber-900",
    red: "bg-red-100 text-red-800",
  };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function SmallButton({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="submit"
      className={`rounded-md px-3 py-1.5 text-sm font-medium ring-1 ring-inset ${danger ? "text-red-700 ring-red-300 hover:bg-red-50" : "text-brand-700 ring-brand-200 hover:bg-brand-50"}`}
    >
      {children}
    </button>
  );
}

export function Tab({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-3 py-1.5 text-sm font-medium ${active ? "bg-brand-600 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
    >
      {children}
    </Link>
  );
}
