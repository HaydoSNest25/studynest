// White StudyNest mark for footers (Hayden, 11 Dec 2026). It sits on a brand-teal
// disc so the white shows up in both light and dark mode. Decorative: the name is
// already in the text beside it.
export function FooterMark({ className = "size-10" }: { className?: string }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-brand-600 p-1.5 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/studynest-mark-white.svg" alt="" className="h-full w-full" />
    </span>
  );
}
