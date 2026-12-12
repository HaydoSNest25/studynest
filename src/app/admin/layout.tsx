import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/app/icons";
import { Logo } from "@/components/site-header";
import { DisplaySettings } from "@/components/display-settings";
import { getDb } from "@/db";
import { attention, navCounts } from "@/modules/admin/analytics";
import { getCurrentUser } from "@/modules/auth/server";
import { AdminNav } from "./admin-nav";
import { ADMIN_NAV } from "./admin-nav-items";
import { allowedPermissions } from "@/modules/security/permissions";
import { QuickSearch } from "./quick-search";
import { StaffHeartbeat } from "./staff-heartbeat";
import { openTaskCount } from "@/modules/staff-tasks/tasks";

export const metadata: Metadata = { title: "Admin · StudyNest", robots: { index: false, follow: false } };

// Counts only for signed-in staff with an authenticator app (the same rule as the pages).
async function NavWithCounts() {
  const me = await getCurrentUser();
  const staff = me && (me.roles.includes("staff") || me.roles.includes("admin")) && me.hasAuthenticator;
  const allowed: string[] = staff ? [...(await allowedPermissions(getDb(), me))] : [];
  if (staff && me.roles.includes("admin")) allowed.push("admin");
  const all = staff ? navCounts(await attention(getDb()).catch(() => [])) : {};
  // Only count work in pages this person can open.
  const counts = Object.fromEntries(Object.entries(all).filter(([href]) => {
    const item = ADMIN_NAV.flatMap((g) => g.items).find((i) => i.href === href);
    return !item?.need || allowed.includes(item.need);
  }));
  if (staff) counts["/admin/tasks"] = await openTaskCount(getDb(), me.id).catch(() => 0);
  return <AdminNav counts={counts} allowed={allowed} />;
}

async function Who() {
  const me = await getCurrentUser();
  if (!me) return null;
  const initials = me.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <Link href="/account" className="flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
      <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
        {initials || "?"}
      </span>
      <span className="hidden sm:inline">Your account</span>
      <span className="sr-only sm:hidden">Your account</span>
    </Link>
  );
}

// Navigation only. Each page and action checks access itself, because a layout
// isn't re-run on every navigation.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 lg:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="relative border-b border-zinc-200 bg-surface lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 print:hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:block lg:py-5">
          <div>
            <Logo className="text-lg [&_img]:size-8" />
            <p className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              <Icon name="shield" className="size-3.5" />
              Staff console
            </p>
          </div>
          <div className="lg:mt-6">
            {/* The menu reads the address (to light up the current page), so it streams in. */}
            <Suspense fallback={<div className="h-10 lg:h-[36rem]" />}>
              <Suspense fallback={<AdminNav counts={{}} allowed={[]} />}>
                <NavWithCounts />
              </Suspense>
            </Suspense>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-zinc-200/80 bg-surface px-5 sm:px-8 print:hidden">
          <QuickSearch />
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden xl:block">
              <DisplaySettings />
            </div>
            <Suspense fallback={null}>
              <Who />
            </Suspense>
          </div>
        </header>
        <main id="main" className="flex-1 px-5 py-6 sm:px-8 sm:py-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
        <StaffHeartbeat />
      </div>
    </div>
  );
}
