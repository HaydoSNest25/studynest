"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Highlights the section you're in. "/host" is exact so it isn't lit on /host/messages.
export function NavLink({ href, exact = false, children, className = "" }: { href: string; exact?: boolean; children: ReactNode; className?: string }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[15px] font-medium transition-colors ${active ? "bg-brand-50 text-brand-800" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"} ${className}`}
    >
      {children}
    </Link>
  );
}
