// Page links for any long list: Previous, numbered pages with gaps, Next.
// Plain links, so it works without JavaScript and every page has its own URL.
import Link from "next/link";
import { Icon } from "./app/icons";

/** Which page numbers to show: always the first, last and the two around the current one. */
export function pageWindow(page: number, pages: number): (number | "gap")[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

export function Pagination({ page, pages, href, label = "Pages" }: { page: number; pages: number; href: (page: number) => string; label?: string }) {
  if (pages <= 1) return null;
  const base = "inline-flex min-w-10 items-center justify-center gap-1 rounded-full px-3 py-2 text-sm font-semibold";
  return (
    <nav aria-label={label} className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
      {page > 1 ? (
        <Link href={href(page - 1)} className={`${base} text-brand-700 ring-1 ring-zinc-200 hover:bg-brand-50`} rel="prev">
          <Icon name="chevron" className="size-4 rotate-180" />Previous
        </Link>
      ) : null}
      {pageWindow(page, pages).map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} className="px-1 text-zinc-500" aria-hidden>…</span>
        ) : p === page ? (
          <span key={p} aria-current="page" className={`${base} bg-brand-600 text-white`}><span className="sr-only">Page </span>{p}</span>
        ) : (
          <Link key={p} href={href(p)} className={`${base} text-zinc-700 ring-1 ring-zinc-200 hover:bg-brand-50`}><span className="sr-only">Page </span>{p}</Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} className={`${base} text-brand-700 ring-1 ring-zinc-200 hover:bg-brand-50`} rel="next">
          Next<Icon name="chevron" className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}
