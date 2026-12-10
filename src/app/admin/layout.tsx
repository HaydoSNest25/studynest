import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/site-header";

export const metadata: Metadata = { title: "Admin · StudyNest", robots: { index: false, follow: false } };

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/enquiries", label: "Enquiries" },
  { href: "/admin/messages", label: "Messages" },
  { href: "/admin/hosts", label: "Hosts" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/supply", label: "Supply by town" },
  { href: "/admin/students", label: "Students" },
  { href: "/admin/agreements", label: "Agreements" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/problems", label: "Problems" },
  { href: "/admin/payment-watch", label: "Payment watch" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/campuses", label: "Campuses" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/settings", label: "Fees and rates" },
  { href: "/admin/activity", label: "Activity log" },
];

// Navigation only. Each page and action checks access itself, because a layout
// isn't re-run on every navigation.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="border-b border-zinc-200 bg-zinc-50 md:w-60 md:border-b-0 md:border-r">
        <div className="p-5">
          <Logo />
          <p className="mt-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Admin</p>
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-5">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-surface hover:text-brand-700">
              {item.label}
            </Link>
          ))}
          <Link href="/account" className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-zinc-500 hover:bg-surface md:mt-4">
            Your account
          </Link>
        </nav>
      </aside>
      <main id="main" className="flex-1 p-5 sm:p-8">
        {children}
      </main>
    </div>
  );
}
