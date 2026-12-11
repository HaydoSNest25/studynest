// Plain, accessible form building blocks in the StudyNest palette (globals.css).
import Image from "next/image";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { StockPhoto } from "./stock-photo";
import { PHOTOS, withUtm, type StockPhoto as Photo } from "@/lib/photos";

/**
 * Sign-in, sign-up and password pages: the form on the left, a photo with the
 * promise on the right (hidden on small screens so the form comes first).
 */
export function AuthCard({ title, intro, photo = PHOTOS.studentsLaughing, children }: { title: string; intro?: string; photo?: Photo; children: ReactNode }) {
  return (
    <main className="grid flex-1 lg:min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="relative flex items-start justify-center overflow-hidden px-6 py-12 sm:py-16 lg:items-center">
        <div aria-hidden className="pointer-events-none absolute -left-40 -top-40 size-96 rounded-full bg-brand-100/60 blur-3xl" />
        <div className="relative w-full max-w-md">
          <Link href="/" className="mb-10 inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-brand-700">
            <Image src="/brand/studynest-mark.svg" alt="" width={40} height={40} priority />
            StudyNest
          </Link>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          {intro && <p className="mt-2 text-zinc-600">{intro}</p>}
          <div className="mt-8 rounded-3xl border border-zinc-200 bg-surface p-6 shadow-xl shadow-brand-900/5 sm:p-8">{children}</div>
          <p className="mt-6 flex items-center gap-2 text-xs text-zinc-500">
            <svg aria-hidden viewBox="0 0 24 24" className="size-4 text-brand-700" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z" /></svg>
            Encrypted connection. We never sell your details.
          </p>
        </div>
      </div>
      <aside className="relative hidden overflow-hidden lg:sticky lg:top-0 lg:block lg:h-screen" aria-label="Why StudyNest">
        <StockPhoto photo={photo} sizes="50vw" priority className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-900/90 via-brand-900/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="text-sm font-semibold tracking-widest text-brand-100 uppercase">Search. Match. Move In.</p>
          <p className="mt-3 max-w-md font-display text-3xl font-bold leading-tight">A room near campus, in a home that gets you.</p>
          <ul className="mt-6 space-y-2 text-brand-50">
            {["Police-checked, ID-checked hosts", "Matched on how you live and study", "Written agreements and secure payments"].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12l4 4 10-10" /></svg>
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-8 text-xs text-brand-100/80">
            Photo by <a href={withUtm(photo.profile)} className="underline">{photo.by}</a> on <a href={withUtm("https://unsplash.com/")} className="underline">Unsplash</a>
          </p>
        </div>
      </aside>
    </main>
  );
}

export function Field({ label, hint, ...input }: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input
        {...input}
        className="block w-full rounded-xl border border-zinc-300 bg-surface px-3.5 py-2.5 text-base outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-600/30"
      />
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

export function Button({ children, ...props }: ComponentProps<"button">) {
  return (
    <button
      {...props}
      className="w-full rounded-full bg-brand-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, ...props }: ComponentProps<"button">) {
  return (
    <button
      {...props}
      className="rounded-md border border-brand-600 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function Alert({ tone = "error", children }: { tone?: "error" | "info"; children: ReactNode }) {
  const styles = tone === "error" ? "border-red-300 bg-red-50 text-red-900" : "border-brand-200 bg-brand-50 text-brand-900";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`mb-4 rounded-md border px-3 py-2 text-sm ${styles}`}>
      {children}
    </p>
  );
}
