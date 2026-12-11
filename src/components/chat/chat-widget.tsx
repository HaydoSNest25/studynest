"use client";
// The "Message us" button that floats bottom right on every public and signed-in page.
// Messages land in Admin > Enquiries and email the team, like the contact form.
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { sendEnquiry } from "@/app/(site)/contact/actions";
import { Captcha } from "@/components/captcha";
import { Icon } from "@/components/app/icons";

const field = "block w-full rounded-xl border border-zinc-300 bg-surface px-3 py-2 text-[15px] outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export function ChatWidget({ name, email, topic }: { name?: string; email?: string; topic?: "hosting" | "student" | "other" }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(sendEnquiry, null);
  const panelId = useId();
  const first = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  // Staff screens and the contact page already have their own ways to talk.
  if (path.startsWith("/admin") || path === "/contact") return null;
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 print:hidden sm:bottom-6 sm:right-6">
      {open && (
        <section
          id={panelId}
          aria-labelledby={`${panelId}-title`}
          className="w-[min(92vw,24rem)] origin-bottom-right overflow-hidden rounded-3xl border border-zinc-200 bg-surface shadow-2xl motion-safe:animate-rise"
        >
          <header className="flex items-start justify-between gap-3 bg-brand-700 px-5 py-4 text-white">
            <div>
              <h2 id={`${panelId}-title`} className="font-display text-lg font-bold">Message the StudyNest team</h2>
              <p className="text-sm text-white/85">Real people in Australia. We reply by email, usually within two business days.</p>
            </div>
            <button type="button" onClick={() => { setOpen(false); button.current?.focus(); }} aria-label="Close" className="rounded-full p-1.5 hover:bg-white/15">
              <Icon name="close" className="size-5" />
            </button>
          </header>
          {state?.ok ? (
            <div className="space-y-3 p-5" role="status">
              <p className="flex items-center gap-2 font-semibold text-green-700"><Icon name="check" className="size-5" />Sent. Thanks!</p>
              <p className="text-sm text-zinc-600">We&apos;ll reply to {email ?? "your email"}. For something urgent or unsafe, call 000.</p>
            </div>
          ) : (
            <form action={action} noValidate className="space-y-3 p-5">
              {state && !state.ok && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">About</span>
                <select name="topic" defaultValue={topic ?? ""} required className={field}>
                  <option value="" disabled>Choose one</option>
                  <option value="student">Finding a room or my stay</option>
                  <option value="hosting">Hosting</option>
                  <option value="institution">School, TAFE or university</option>
                  <option value="other">Something else</option>
                </select>
                {errors.topic && <span className="mt-1 block text-sm text-red-700">{errors.topic}</span>}
              </label>
              {name && email ? (
                <>
                  <input type="hidden" name="name" value={name} />
                  <input type="hidden" name="email" value={email} />
                </>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Name</span>
                    <input name="name" autoComplete="name" required maxLength={200} className={field} />
                    {errors.name && <span className="mt-1 block text-sm text-red-700">{errors.name}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Email</span>
                    <input name="email" type="email" autoComplete="email" required className={field} />
                    {errors.email && <span className="mt-1 block text-sm text-red-700">{errors.email}</span>}
                  </label>
                </div>
              )}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Message</span>
                <textarea ref={first} name="message" rows={4} required maxLength={5000} className={field} placeholder="How can we help?" />
                {errors.message && <span className="mt-1 block text-sm text-red-700">{errors.message}</span>}
              </label>
              <div aria-hidden className="absolute -left-[9999px]">
                <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
              <Captcha action="chat" attempt={state} />
              <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-60">
                {pending ? "Sending…" : "Send message"}
              </button>
              <p className="text-xs text-zinc-600">We use your details only to reply. <a href="/support" className="underline">Help lines and services</a></p>
            </form>
          )}
        </section>
      )}
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3.5 font-semibold text-white shadow-xl ring-4 ring-white/60 transition hover:-translate-y-0.5 hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:ring-black/30"
      >
        <Icon name={open ? "close" : "message"} className="size-5" />
        {open ? "Close" : "Message us"}
      </button>
    </div>
  );
}
