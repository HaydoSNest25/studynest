"use client";
// The admin sidebar: pages grouped by the job they do, with a count beside any
// page that has work waiting. Counts come from the same list as the dashboard queue.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "@/components/app/icons";

type Item = { href: string; label: string; icon: IconName; exact?: boolean };

export const ADMIN_NAV: { heading: string; items: Item[] }[] = [
  { heading: "", items: [{ href: "/admin", label: "Overview", icon: "grid", exact: true }] },
  {
    heading: "Work queue",
    items: [
      { href: "/admin/problems", label: "Problems", icon: "alert" },
      { href: "/admin/listing-reports", label: "Listing reports", icon: "eye" },
      { href: "/admin/payment-watch", label: "Payment watch", icon: "eye" },
      { href: "/admin/messages", label: "Messages", icon: "message" },
      { href: "/admin/enquiries", label: "Enquiries", icon: "inbox" },
      { href: "/admin/deletions", label: "Deletion requests", icon: "trash" },
    ],
  },
  {
    heading: "People",
    items: [
      { href: "/admin/users", label: "All accounts", icon: "users" },
      { href: "/admin/hosts", label: "Hosts", icon: "home" },
      { href: "/admin/students", label: "Students", icon: "school" },
    ],
  },
  {
    heading: "Rooms",
    items: [
      { href: "/admin/listings", label: "Listings", icon: "bed" },
      { href: "/admin/supply", label: "Supply by town", icon: "map" },
      { href: "/admin/campuses", label: "Campuses", icon: "pin" },
    ],
  },
  {
    heading: "Bookings and money",
    items: [
      { href: "/admin/bookings", label: "Bookings", icon: "receipt" },
      { href: "/admin/agreements", label: "Agreements", icon: "file" },
      { href: "/admin/settings", label: "Fees and rates", icon: "sliders" },
    ],
  },
  {
    heading: "Records",
    items: [
      { href: "/admin/reviews", label: "Reviews", icon: "star" },
      { href: "/admin/activity", label: "Activity log", icon: "activity" },
      { href: "/admin/errors", label: "Errors", icon: "alert" },
    ],
  },
];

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

function Links({ counts, onNavigate }: { counts: Record<string, number>; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <div className="flex flex-col gap-5">
      {ADMIN_NAV.map((group) => (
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

export function AdminNav({ counts }: { counts: Record<string, number> }) {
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
        <Links counts={counts} />
      </nav>
      <details ref={menu} className="lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 ring-1 ring-zinc-200 [&::-webkit-details-marker]:hidden">
          <Icon name="menu" className="size-[18px]" />
          Admin menu
          <Count n={waiting} />
        </summary>
        <nav aria-label="Admin (phone)" className="animate-rise absolute inset-x-3 top-full z-40 mt-1 max-h-[75vh] overflow-y-auto rounded-xl border border-zinc-200 bg-surface p-3 shadow-lg">
          <Links counts={counts} />
        </nav>
      </details>
    </>
  );
}
