"use client";
import { startTransition, useActionState } from "react";
import { Alert, Button } from "@/components/form";
import { Captcha } from "@/components/captcha";
import type { ApplyResult } from "@/modules/careers/careers";
import { applyForJob } from "./actions";

const input =
  "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600 aria-[invalid=true]:border-red-600";

type Field = "name" | "email" | "phone" | "note" | "cv" | "consent";

export function ApplyForm({ slug, title }: { slug: string; title: string }) {
  const [state, action, pending] = useActionState<ApplyResult | null, FormData>(applyForJob.bind(null, slug), null);
  if (state?.ok) {
    return (
      <Alert tone="info">
        Thanks, your application for {title} has been sent. We&apos;ll reply by email, whatever the outcome.
      </Alert>
    );
  }
  const errors: Partial<Record<Field, string>> = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const field = (name: Field) => ({
    name,
    id: `apply-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `apply-${name}-error` : undefined,
  });
  const err = (name: Field) => (errors[name] ? <span id={`apply-${name}-error`} className="mt-1 block text-sm text-red-700">{errors[name]}</span> : null);

  return (
    // Submitted by hand (not form action) so a failed try keeps what the person typed.
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {state && !state.ok && <Alert>{state.error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block" htmlFor="apply-name">
          <span className="mb-1 block text-sm font-medium">Your name</span>
          <input {...field("name")} className={input} autoComplete="name" required maxLength={200} />
          {err("name")}
        </label>
        <label className="block" htmlFor="apply-email">
          <span className="mb-1 block text-sm font-medium">Email</span>
          <input {...field("email")} className={input} type="email" autoComplete="email" required />
          {err("email")}
        </label>
        <label className="block" htmlFor="apply-phone">
          <span className="mb-1 block text-sm font-medium">Phone (optional)</span>
          <input {...field("phone")} className={input} type="tel" autoComplete="tel" maxLength={30} />
          {err("phone")}
        </label>
        <label className="block" htmlFor="apply-cv">
          <span className="mb-1 block text-sm font-medium">CV or résumé (PDF or Word, up to 4 MB)</span>
          <input {...field("cv")} type="file" required accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
          {err("cv")}
        </label>
      </div>
      <label className="block" htmlFor="apply-note">
        <span className="mb-1 block text-sm font-medium">Why are you interested in this role?</span>
        <textarea {...field("note")} className={input} rows={6} required minLength={20} maxLength={5000} />
        {err("note")}
      </label>
      <div aria-hidden className="absolute -left-[9999px]">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm text-zinc-700" htmlFor="apply-consent">
        <input {...field("consent")} type="checkbox" value="yes" required className="mt-1" />
        <span>
          I agree to StudyNest keeping my application to consider me for this role. My CV is deleted once a decision is made.
        </span>
      </label>
      {err("consent")}
      <Captcha action="careers" attempt={state} />
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send application"}</Button>
    </form>
  );
}
