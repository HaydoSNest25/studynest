// Shared frame for multi-step profile forms (student profile, host onboarding).
// Named, clickable steps with done ticks, a "why we ask" note and a form card.
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export type Step = { key: string; title: string; href: string; done: boolean; icon: IconName };

export function StepShell({ back, steps, current, why, children }: {
  back: { href: string; label: string };
  steps: Step[];
  current: string;
  why: string;
  children: ReactNode;
}) {
  const index = Math.max(0, steps.findIndex((s) => s.key === current));
  const step = steps[index];
  const done = steps.filter((s) => s.done).length;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        {back.label}
      </Link>

      <nav aria-label="Steps" className="mt-5">
        <ol className="flex gap-1.5 sm:gap-2">
          {steps.map((s, i) => {
            const isCurrent = s.key === current;
            return (
              <li key={s.key} className="min-w-0 flex-1">
                <Link
                  href={s.href}
                  aria-current={isCurrent ? "step" : undefined}
                  className="group block rounded-lg pt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <span
                    aria-hidden
                    className={`block h-1.5 rounded-full transition ${isCurrent ? "bg-brand-600" : s.done ? "bg-brand-300" : "bg-zinc-200 group-hover:bg-zinc-300"}`}
                  />
                  <span className={`mt-2 hidden items-center gap-1 truncate text-xs font-medium sm:flex ${isCurrent ? "text-brand-800" : "text-zinc-500 group-hover:text-zinc-800"}`}>
                    {s.done && <Icon name="check" className="size-3.5 shrink-0 text-brand-600" />}
                    <span className="truncate">{s.title}</span>
                  </span>
                  <span className="sr-only">
                    {`Step ${i + 1}: ${s.title}${s.done ? ", done" : ""}${isCurrent ? ", current step" : ""}`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-6 flex items-start gap-4">
        <span className="hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 sm:flex">
          <Icon name={step.icon} className="size-6" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-500">
            Step {index + 1} of {steps.length} · {done} done
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">{step.title}</h1>
        </div>
      </div>

      <div className="mt-4 flex gap-3 rounded-2xl bg-brand-50/70 px-4 py-3 text-sm text-zinc-700 ring-1 ring-brand-100">
        <Icon name="eye" className="mt-0.5 size-4 shrink-0 text-brand-700" />
        <p><strong className="font-semibold text-zinc-900">Why we ask:</strong> {why}</p>
      </div>

      <div className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}

// Card on an overview page linking to one step.
export function StepCard({ href, title, summary, done, icon }: { href?: string; title: string; summary: string; done: boolean; icon: IconName }) {
  const body = (
    <>
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${done ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700"}`}>
        <Icon name={done ? "check" : icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-zinc-900">{title}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${done ? "bg-brand-50 text-brand-800 ring-brand-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}
          >
            {done ? "Done" : "To do"}
          </span>
        </span>
        <span className="mt-1 block text-sm text-zinc-600">{summary}</span>
      </span>
    </>
  );
  if (!href) return <div className="flex h-full items-start gap-3 rounded-2xl border border-zinc-200 p-4">{body}</div>;
  return (
    <Link
      href={href}
      className="group flex h-full items-start gap-3 rounded-2xl border border-zinc-200 p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md motion-reduce:hover:translate-y-0"
    >
      {body}
      <span className="sr-only">{done ? "Edit" : "Start"} {title}</span>
      <span
        aria-hidden
        className={`self-center rounded-full px-3 py-1 text-sm font-semibold transition ${done ? "text-brand-700 ring-1 ring-brand-200 group-hover:bg-brand-50" : "bg-brand-600 text-white group-hover:bg-brand-hover"}`}
      >
        {done ? "Edit" : "Start"}
      </span>
    </Link>
  );
}

// Progress bar with a visible count, used above step cards.
export function StepProgress({ done, total }: { done: number; total: number }) {
  const pct = Math.round((done / total) * 100);
  return (
    <div className="mb-5">
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="font-medium text-zinc-700">{done === total ? "All done" : `${total - done} left to do`}</span>
        <span className="text-zinc-500">{pct}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-zinc-200" role="progressbar" aria-label="Profile progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-all" style={{ width: `${Math.max(pct, done ? 0 : 2)}%` }} />
      </div>
    </div>
  );
}
