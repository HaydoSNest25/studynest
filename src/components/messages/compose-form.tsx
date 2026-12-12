"use client";
import { useActionState, useRef, useState } from "react";
import { useTypingPing } from "./live-thread";

export type ComposeState = { error: string; values: { subject?: string; body: string }; attempt: number } | null;

const MAX = 4000;

// A message box that keeps what was typed when sending fails (for example, too long).
// Enter sends and Shift+Enter adds a line (on phones Enter adds a line); the box grows
// as you type; optional suggested replies drop text in to edit.
export function ComposeForm({
  action,
  withSubject = false,
  hidden,
  submitLabel = "Send",
  placeholder,
  note,
  suggestions,
  typingFor,
}: {
  action: (state: ComposeState, form: FormData) => Promise<ComposeState>;
  withSubject?: boolean;
  hidden?: Record<string, string>;
  submitLabel?: string;
  placeholder?: string;
  note?: string;
  suggestions?: string[];
  /** The conversation to show typing dots in while this box is typed in (D-073). */
  typingFor?: number;
}) {
  const ping = useTypingPing(typingFor);
  const [state, formAction, pending] = useActionState(action, null);
  const [length, setLength] = useState(state?.values.body.length ?? 0);
  const text = useRef<HTMLTextAreaElement>(null);
  const input =
    "block w-full rounded-xl border border-zinc-300 bg-surface px-3.5 py-2.5 text-base outline-none transition focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15";

  function grow(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
    setLength(el.value.length);
  }

  function suggest(s: string) {
    const el = text.current;
    if (!el) return;
    el.value = el.value ? `${el.value.trimEnd()}\n${s}` : s;
    grow(el);
    el.focus();
  }

  return (
    <form key={state?.attempt ?? 0} action={formAction} className="space-y-3">
      {state && (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      )}
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {withSubject && (
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Subject</span>
          <input name="subject" maxLength={120} required defaultValue={state?.values.subject} className={input} />
        </label>
      )}
      {suggestions && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Suggested replies" role="group">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => suggest(s)}
              className="rounded-full border border-zinc-300 bg-surface px-3 py-1 text-sm text-zinc-700 transition hover:border-brand-300 hover:bg-brand-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Message</span>
        <textarea
          ref={text}
          name="body"
          rows={3}
          maxLength={MAX}
          required
          placeholder={placeholder}
          defaultValue={state?.values.body}
          onInput={(e) => {
            grow(e.currentTarget);
            ping();
          }}
          onKeyDown={(e) => {
            const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
            if (e.key === "Enter" && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (e.currentTarget.value.trim()) e.currentTarget.form?.requestSubmit();
            }
          }}
          aria-describedby="compose-help"
          className={`${input} resize-none`}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="compose-help" className="text-xs text-zinc-600">
          {note ? `${note} ` : ""}
          <span className="hidden sm:inline">Enter to send, Shift+Enter for a new line.</span>
          {length > MAX - 400 && <span className="ml-1 font-medium">{MAX - length} characters left.</span>}
        </p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center rounded-full bg-brand-600 px-6 py-2.5 font-semibold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
        >
          {pending ? "Sending…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
