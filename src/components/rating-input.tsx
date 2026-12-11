// A 1-5 rating as a row of numbered tiles (real radio buttons). Used for reviews.
export function RatingInput({ name, label, required = true }: { name: string; label: string; required?: boolean }) {
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1.5">
      <legend className="float-left text-sm font-medium text-zinc-800">{label}</legend>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-zinc-300 bg-surface text-sm font-semibold text-zinc-700 transition hover:border-brand-300 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-600 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600"
          >
            <input type="radio" name={name} value={n} required={required} className="sr-only" />
            {n}
            <span className="sr-only"> out of 5</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Average ratings per aspect as short bars.
export function AspectBars({ aspects }: { aspects: { key: string; label: string; average: number | null }[] }) {
  if (aspects.length === 0) return null;
  return (
    <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
      {aspects.map((a) => (
        <div key={a.key} className="flex items-center gap-3">
          <dt className="w-40 shrink-0 text-sm text-zinc-700">{a.label}</dt>
          <dd className="flex flex-1 items-center gap-2">
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200">
              <span className="block h-full rounded-full bg-brand-600" style={{ width: `${((a.average ?? 0) / 5) * 100}%` }} />
            </span>
            <span className="w-8 text-right text-sm font-semibold tabular-nums">{a.average?.toFixed(1)}</span>
            <span className="sr-only"> out of 5</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
