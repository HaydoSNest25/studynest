"use client";
import { useActionState } from "react";
import { REPORT_REASON_LABELS } from "./report-reasons";
import { reportListingAction } from "./report-actions";

export function ReportForm({ listingId }: { listingId: number }) {
  const [state, action, pending] = useActionState(reportListingAction, null);
  if (state?.ok) return <p role="status" className="text-sm text-brand-800">{state.ok}</p>;
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm font-medium text-zinc-600 underline hover:text-zinc-900 [&::-webkit-details-marker]:hidden">
        Report this room
      </summary>
      <form action={action} className="mt-3 space-y-3 text-sm">
        <input type="hidden" name="listingId" value={listingId} />
        <fieldset>
          <legend className="mb-1 font-medium">What&apos;s wrong?</legend>
          {Object.entries(REPORT_REASON_LABELS).map(([value, label]) => (
            <label key={value} className="flex items-start gap-2 py-0.5">
              <input type="radio" name="reason" value={value} required className="mt-1 accent-brand-600" />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1 block font-medium">Details (optional)</span>
          <textarea name="details" rows={3} maxLength={1000} className="block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2" />
        </label>
        {state?.error && <p role="alert" className="text-red-700">{state.error}</p>}
        <p className="text-xs text-zinc-500">If anyone is in danger, call 000 first.</p>
        <button type="submit" disabled={pending} className="rounded-full px-4 py-2 font-semibold text-red-800 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60">
          {pending ? "Sending…" : "Send report"}
        </button>
      </form>
    </details>
  );
}
