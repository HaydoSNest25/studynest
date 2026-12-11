"use client";
// The admin sidebar: pages grouped by the job they do, with a count beside any
// page that has work waiting. Counts come from the same list as the dashboard queue.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/app/icons";
import { ADMIN_NAV, type Item } from "./admin-nav-items";

function isActive(path: string, item: Item) {
  return item.exact ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);
}

function Count({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-brand-600 px-2 py-px text-xs font-semibold text-white tabular-nums">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> waiting</span>
    </span>
  );
}

function Links({ counts, allowed, onNavigate }: { counts: Record<string, number>; allowed: string[]; onNavigate?: () => void }) {
  const path = usePathname();
  const groups = ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.need || allowed.includes(i.need)) })).filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <div key={group.heading || "top"}>
          {group.heading && <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">{group.heading}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(path, item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                      active ? "bg-brand-50 text-brand-800" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                    }`}
                  >
                    <span aria-hidden className={`absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand-600 transition-opacity ${active ? "opacity-100" : "opacity-0"}`} />
                    <Icon name={item.icon} className={`size-[18px] shrink-0 ${active ? "text-brand-700" : "text-zinc-400 group-hover:text-zinc-600"}`} />
                    {item.label}
                    <Count n={counts[item.href]} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function AdminNav({ counts, allowed }: { counts: Record<string, number>; allowed: string[] }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  // Close the phone menu after moving to another page.
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [path]);
  const waiting = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <nav aria-label="Admin" className="hidden lg:block">
        <Links counts={counts} allowed={allowed} />
      </nav>
      <details ref={menu} className="lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 ring-1 ring-zinc-200 [&::-webkit-details-marker]:hidden">
          <Icon name="menu" className="size-[18px]" />
          Admin menu
          <Count n={waiting} />
        </summary>
        <nav aria-label="Admin (phone)" className="animate-rise absolute inset-x-3 top-full z-40 mt-1 max-h-[75vh] overflow-y-auto rounded-xl border border-zinc-200 bg-surface p-3 shadow-lg">
          <Links counts={counts} allowed={allowed} />
        </nav>
      </details>
    </>
  );
}
