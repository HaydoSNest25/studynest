// A step-by-step progress line and number tiles, shared by the host and student homes.
import { Panel } from "@/components/app/app-shell";
import { Icon, type IconName } from "@/components/app/icons";
import { JourneyDone } from "./journey-done";

export type JourneyStep = { key: string; label: string; detail: string; state: "done" | "current" | "upcoming" };

export function Journey({ steps, next, id = "home", doneTitle = "All done. You're set up." }: { steps: JourneyStep[]; next: (key: string) => string | undefined; id?: string; doneTitle?: string }) {
  const current = steps.find((s) => s.state === "current");
  // Everything done: celebrate once, then the tile stays away.
  if (steps.every((s) => s.state === "done")) return <JourneyDone id={id} count={steps.length} title={doneTitle} />;
  return (
    <Panel className="mb-6">
      <h2 className="sr-only">Your Progress</h2>
      <ol className="flex flex-col gap-4 md:flex-row md:gap-0">
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex gap-3 md:flex-1 md:flex-col md:items-center md:text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={`absolute -top-4 left-[15px] h-4 w-0.5 md:top-[15px] md:right-1/2 md:left-auto md:h-0.5 md:w-full ${step.state === "upcoming" ? "bg-zinc-200" : "bg-brand-600"}`}
              />
            )}
            <span
              aria-hidden
              className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                step.state === "done"
                  ? "bg-brand-600 text-white"
                  : step.state === "current"
                    ? "bg-surface text-brand-700 ring-2 ring-brand-600"
                    : "bg-surface text-zinc-400 ring-1 ring-zinc-300"
              }`}
            >
              {step.state === "done" ? <Icon name="check" className="size-4" /> : i + 1}
            </span>
            <span className="md:mt-2 md:px-1">
              <span className={`block text-sm font-semibold ${step.state === "upcoming" ? "text-zinc-500" : "text-zinc-900"}`}>
                {step.label}
                <span className="sr-only">{step.state === "done" ? " (done)" : step.state === "current" ? " (next)" : " (later)"}</span>
              </span>
              <span className="block text-xs text-zinc-500">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      {current && (
        <p className="mt-5 flex items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <Icon name="sparkle" className="size-4 shrink-0" />
          <span>
            <strong>Next:</strong> {next(current.key) ?? current.label}
          </span>
        </p>
      )}
    </Panel>
  );
}

export function Stat({ icon, label, value, note }: { icon: IconName; label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
      <dt className="flex items-center gap-2 text-sm text-zinc-600">
        <Icon name={icon} className="size-4 text-brand-700" />
        {label}
      </dt>
      <dd className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight">{value}</dd>
      <dd className="mt-1 text-xs text-zinc-500">{note}</dd>
    </div>
  );
}

