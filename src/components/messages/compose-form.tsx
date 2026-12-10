"use client";
import { useActionState } from "react";

export type ComposeState = { error: string; values: { subject?: string; body: string }; attempt: number } | null;

// A message box that keeps what was typed when sending fails (for example, too long).
export function ComposeForm({
  action,
  withSubject = false,
  hidden,
  submitLabel = "Send",
  placeholder,
  note,
}: {
  action: (state: ComposeState, form: FormData) => Promise<ComposeState>;
  withSubject?: boolean;
  hidden?: Record<string, string>;
  submitLabel?: string;
  placeholder?: string;
  note?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const input = "block w-full rounded-md border border-zinc-300 px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
  return (
    <form key={state?.attempt ?? 0} action={formAction} className="space-y-3">
      {state && (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      )}
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {withSubject && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Subject</span>
          <input name="subject" maxLength={120} required defaultValue={state?.values.subject} className={input} />
        </label>
      )}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Message</span>
        <textarea name="body" rows={4} maxLength={4000} required placeholder={placeholder} defaultValue={state?.values.body} className={input} />
      </label>
      {note && <p className="text-xs text-zinc-500">{note}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
      >
        {pending ? "Sending…" : submitLabel}
      </button>
    </form>
  );
}
