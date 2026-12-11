// The loading screen (D-037): the StudyNest mark, centred, with a soft teal shimmer
// sweeping across it. Pure CSS, no JavaScript. With reduced motion it stays still.
export function BrandLoader({ label = "Loading…", compact = false }: { label?: string; compact?: boolean }) {
  return (
    <div aria-busy="true" className={`flex flex-col items-center justify-center gap-3 ${compact ? "py-10" : "min-h-[50vh] py-16"}`}>
      <div aria-hidden className={`brand-shimmer ${compact ? "size-12" : "size-16"}`} />
      <p aria-live="polite" className="text-sm font-medium text-zinc-500">
        {label}
      </p>
    </div>
  );
}
