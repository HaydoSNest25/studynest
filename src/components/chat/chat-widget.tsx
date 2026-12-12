"use client";
// The "Message us" button that floats bottom right on every public and signed-in page.
// Visitors: messages land in Admin > Enquiries and email the team, like the contact form.
// Signed-in students and hosts get live chat with the team instead (D-069).
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { sendEnquiry } from "@/app/(site)/contact/actions";
import { Captcha } from "@/components/captcha";
import { Icon } from "@/components/app/icons";
import { LiveChatPanel } from "./live-chat-panel";

const field = "block w-full rounded-xl border border-zinc-300 bg-surface px-3 py-2 text-[15px] outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

type LiveData = { online: boolean; member: boolean; viewerId?: string; chat?: Parameters<typeof LiveChatPanel>[0]["chat"] };

export function ChatWidget({
  name,
  email,
  topic,
  inboxHref,
}: {
  name?: string;
  email?: string;
  topic?: "hosting" | "student" | "other";
  inboxHref?: string;
}) {
  const [live, setLive] = useState<LiveData | null>(null);
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(sendEnquiry, null);
  const panelId = useId();
  const first = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Find out whether the team is around (and load a member's chat) each time it opens.
  useEffect(() => {
    if (!open) return;
    let stop = false;
    void fetch("/api/support/chat", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<LiveData>) : null))
      .then((d) => !stop && setLive(d))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [open]);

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

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 print:hidden sm:bottom-6 sm:right-6">
      {open && (
        <section
          id={panelId}
          aria-labelledby={`${panelId}-title`}
          className="w-[min(94vw,25rem)] origin-bottom-right overflow-hidden rounded-[1.75rem] border border-zinc-200/80 bg-surface shadow-[0_24px_64px_-12px_rgb(0_0_0/0.35)] ring-1 ring-black/5 motion-safe:animate-rise"
        >
          <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-deep px-5 pb-5 pt-4 text-white">
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white shadow-md ring-1 ring-white/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/studynest-mark.svg" alt="" className="size-8" />
                </span>
                <div>
                  <h2 id={`${panelId}-title`} className="font-display text-lg font-bold leading-tight">StudyNest Support</h2>
                  <p className="flex items-center gap-1.5 text-sm text-white/85">
                    {live?.online && <span aria-hidden className="size-2 rounded-full bg-emerald-300 ring-2 ring-emerald-300/30" />}
                    {live?.online ? "Online Now" : "Real People in Australia"}
                  </p>
                </div>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="rounded-full p-2 transition hover:bg-white/15">
                <Icon name="close" className="size-5" />
              </button>
            </div>
            {!(live?.member && inboxHref) && (
              <p className="relative mt-4 rounded-2xl bg-white/10 px-4 py-3 text-sm leading-relaxed text-white/95 ring-1 ring-white/15 backdrop-blur-sm">
                G&apos;day! Send us a message and we&apos;ll reply by email, usually within two business days.
              </p>
            )}
          </header>
          {live?.member && live.viewerId && inboxHref ? (
            <LiveChatPanel viewerId={live.viewerId} chat={live.chat ?? null} online={live.online} inboxHref={inboxHref} />
          ) : state?.ok ? (
            <div className="space-y-3 p-6 text-center" role="status">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-700 ring-8 ring-brand-50/50">
                <Icon name="check" className="size-7" />
              </span>
              <p className="font-display text-lg font-bold text-zinc-900">Message sent</p>
              <p className="text-sm text-zinc-600">We&apos;ll reply to {email ?? "your email"}. For something urgent or unsafe, call 000.</p>
              <button type="button" onClick={close} className="mt-2 rounded-full px-5 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Done</button>
            </div>
          ) : (
            <form action={action} noValidate className="space-y-4 p-5">
              {state && !state.ok && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-zinc-900">What&apos;s it about?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {TOPICS.map(([value, label, icon]) => (
                    <label key={value} className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 text-sm font-medium text-zinc-800 transition hover:border-brand-300 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600">
                      <input type="radio" name="topic" value={value} defaultChecked={topic === value} required className="sr-only" />
                      <Icon name={icon} className="size-4 shrink-0 text-brand-700" />
                      {label}
                    </label>
                  ))}
                </div>
                {errors.topic && <span className="mt-1 block text-sm text-red-700">{errors.topic}</span>}
              </fieldset>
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
                <span className="mb-1 block text-sm font-semibold text-zinc-900">Message</span>
                <textarea ref={first} name="message" rows={4} required maxLength={5000} className={`${field} resize-none`} placeholder="How can we help?" />
                {errors.message && <span className="mt-1 block text-sm text-red-700">{errors.message}</span>}
              </label>
              <div aria-hidden className="absolute -left-[9999px]">
                <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
              <Captcha action="chat" attempt={state} />
              <button type="submit" disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-600 to-brand-700 px-5 py-3 font-semibold text-white shadow-md transition hover:shadow-lg hover:brightness-110 disabled:opacity-60">
                {pending ? "Sending…" : <>Send message<Icon name="chevron" className="size-4" /></>}
              </button>
              <div className="flex items-center justify-between gap-3 border-t border-zinc-100 pt-3 text-xs text-zinc-600">
                <a href="/support" className="font-medium text-brand-700 hover:underline">Help and support</a>
                <span>Urgent or unsafe? Call <strong className="text-zinc-900">000</strong></span>
              </div>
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
        aria-label={open ? "Close messages" : undefined}
        className="group inline-flex h-14 items-center gap-2.5 rounded-full bg-gradient-to-br from-brand-600 to-brand-deep pl-4 pr-5 font-semibold text-white shadow-[0_12px_32px_-8px_rgb(2_125_142/0.65)] ring-1 ring-white/20 transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-8px_rgb(2_125_142/0.75)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 motion-reduce:transform-none"
      >
        <span className="grid size-8 place-items-center rounded-full bg-white/15 ring-1 ring-white/25 transition group-hover:bg-white/25">
          <Icon name={open ? "close" : "message"} className="size-[18px]" />
        </span>
        {open ? "Close" : "Message Us"}
      </button>
    </div>
  );
}

const TOPICS = [
  ["student", "Finding a room", "search"],
  ["hosting", "Hosting", "home"],
  ["institution", "School or uni", "school"],
  ["other", "Something else", "message"],
] as const;
