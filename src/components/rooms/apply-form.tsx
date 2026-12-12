"use client";
import { useActionState } from "react";
import { DateInput } from "@/components/date-input";
import { applyForRoomAction } from "@/app/student/applications/actions";

const input = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export function ApplyForm({ listingId, moveIn, weeks }: { listingId: number; moveIn: string; weeks: string }) {
  const [state, action, pending] = useActionState(applyForRoomAction, null);
  const v = state?.values ?? { moveInOn: moveIn, weeks, message: "" };
  return (
    <form key={state?.attempt ?? 0} action={action} className="space-y-3">
      {state && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{state.error}</p>}
      <input type="hidden" name="listingId" value={listingId} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Move in</span>
          <DateInput name="moveInOn" required defaultValue={v.moveInOn} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Weeks</span>
          <input type="number" name="weeks" min={1} max={104} required defaultValue={v.weeks} className={input} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note to the host</span>
        <textarea name="message" rows={4} minLength={20} maxLength={2000} required defaultValue={v.message} placeholder="Why this room suits you, and anything the host should know." className={input} />
      </label>
      <p className="text-xs text-zinc-500">The host sees your profile, your Student verified badge and whether the rent fits what you can afford. Never your documents, income, phone or email.</p>
      <button type="submit" disabled={pending} className="w-full rounded-md bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50">
        {pending ? "Sending…" : "Send Application"}
      </button>
    </form>
  );
}
