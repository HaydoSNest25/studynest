"use client";
// Friendly fallback when a signed-in page fails to load (for example the
// database is waking up, or an update to it hasn't been applied yet). Shows a
// reference code that matches the server logs, never the error itself.
import Link from "next/link";

export function PageError({ error, retry, staff = false }: { error: unknown; retry: () => void; staff?: boolean }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <div role="alert" className="mx-auto my-10 max-w-xl rounded-2xl bg-surface p-6 shadow-sm ring-1 ring-zinc-200 sm:p-8">
      <h1 className="text-xl font-semibold text-zinc-900">This page didn&apos;t load</h1>
      <p className="mt-2 text-zinc-600">
        Something went wrong on our side. Nothing you entered has been lost. Please try again in a moment.
      </p>
      {staff && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          If this keeps happening straight after an update, the database may need its update too: in GitHub, run
          Actions → Migrate database, then try again.
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          Try Again
        </button>
        <Link href="/account" className="font-medium text-brand-700 hover:underline">
          Go to my account
        </Link>
      </div>
      {digest && <p className="mt-6 text-xs text-zinc-500">Reference: {digest}</p>}
    </div>
  );
}
