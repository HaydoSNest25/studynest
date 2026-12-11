// The frame around every signed-in page: header with the menu that fits the
// person's account, a calm grey canvas and a small footer.
import Link from "next/link";
import { QuickSignOut } from "./quick-sign-out";
import { Suspense, type ReactNode } from "react";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { unreadCount } from "@/modules/messaging/messaging";
import { Logo } from "../site-header";
import { ACKNOWLEDGEMENT, companyLine } from "@/lib/company";
import { DisplaySettings } from "../display-settings";
import { Container } from "../ui";
import { FooterMark } from "../footer-mark";
import { Icon, type IconName } from "./icons";
import { NavLink } from "./nav-link";

type Item = { href: string; label: string; icon: IconName; exact?: boolean; badge?: number; menu?: boolean };

async function navItems(): Promise<{ items: Item[]; name: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const items: Item[] = [];
  if (user.roles.includes("host")) {
    const unread = await unreadCount(getDb(), user.id).catch(() => 0);
    items.push(
      { href: "/host", label: "Hosting", icon: "home", exact: true },
      { href: "/host/applications", label: "Applications", icon: "receipt" },
      { href: "/host/bookings", label: "Bookings", icon: "bed" },
      { href: "/host/messages", label: "Messages", icon: "message", badge: unread },
      { href: "/host/payments", label: "Payments", icon: "wallet" },
    );
  }
  if (user.roles.includes("student")) {
    const unread = user.roles.includes("host") ? 0 : await unreadCount(getDb(), user.id).catch(() => 0);
    items.push(
      { href: "/rooms", label: "Find a room", icon: "search" },
      { href: "/student/saved", label: "Saved", icon: "heart" },
      { href: "/student/applications", label: "Applications", icon: "receipt" },
      { href: "/student/bookings", label: "Bookings", icon: "bed" },
      ...(user.roles.includes("host") ? [] : [{ href: "/student/messages", label: "Messages", icon: "message" as const, badge: unread }]),
      { href: "/student", label: "My profile", icon: "user", exact: true, menu: true },
    );
  }
  if (user.roles.includes("staff") || user.roles.includes("admin")) items.push({ href: "/admin", label: "Admin", icon: "grid", menu: true });
  items.push({ href: "/account", label: "Account and security", icon: "key", menu: true });
  items.push({ href: "/support", label: "Help and support", icon: "heart", menu: true });
  return { items, name: user.name };
}

function initialsOf(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white tabular-nums">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

async function Nav() {
  const nav = await navItems();
  if (!nav) {
    return (
      <Link href="/sign-in" className="text-[15px] font-medium text-brand-700">Sign in</Link>
    );
  }
  return (
    <>
      <div className="hidden items-center gap-2 xl:flex">
        <nav aria-label="Your StudyNest" className="flex items-center gap-1">
          {nav.items.filter((i) => !i.menu).map((i) => (
            <NavLink key={i.href} href={i.href} exact={i.exact}>
              <Icon name={i.icon} className="size-[18px]" />
              {i.label}
              <Badge n={i.badge} />
            </NavLink>
          ))}
        </nav>
        {/* Account things sit behind your initials, so the bar never gets crowded. */}
        <details className="group relative">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initialsOf(nav.name)}</span>
            <span className="max-w-32 truncate">{nav.name.split(/\s+/)[0]}</span>
            <span className="sr-only">: your account menu</span>
          </summary>
          <nav aria-label="Your account" className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-zinc-200 bg-surface p-2 shadow-lg">
            {nav.items.filter((i) => i.menu).map((i) => (
              <NavLink key={i.href} href={i.href} exact={i.exact} className="w-full rounded-lg py-2.5">
                <Icon name={i.icon} />
                {i.label}
              </NavLink>
            ))}
            <div className="mt-1 border-t border-zinc-200 pt-1"><QuickSignOut /></div>
          </nav>
        </details>
      </div>
      <details className="group xl:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full px-3 py-2 font-medium text-brand-700 ring-1 ring-brand-200 [&::-webkit-details-marker]:hidden">
          Menu
          <Badge n={nav.items.reduce((n, i) => n + (i.badge ?? 0), 0)} />
        </summary>
        <nav aria-label="Your StudyNest (mobile)" className="absolute inset-x-0 top-full border-b border-zinc-200 bg-surface shadow-lg">
          <Container className="flex flex-col gap-1 py-3">
            {nav.items.map((i) => (
              <NavLink key={i.href} href={i.href} exact={i.exact} className="rounded-lg py-3">
                <Icon name={i.icon} />
                {i.label}
                <Badge n={i.badge} />
              </NavLink>
            ))}
            <div className="border-t border-zinc-200 pt-1"><QuickSignOut className="py-3" /></div>
          </Container>
        </nav>
      </details>
    </>
  );
}

export function AppShell({ children, width = "max-w-4xl" }: { children: ReactNode; width?: string }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-surface print:hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
          Skip to content
        </a>
        <Container className="relative flex h-16 items-center justify-between gap-6">
          <Logo className="text-lg [&_img]:size-9" />
          <Suspense fallback={<span className="h-9" />}>
            <Nav />
          </Suspense>
        </Container>
      </header>
      <main id="main" className="flex-1 bg-zinc-50 py-8 sm:py-12 print:bg-white print:py-0">
        <Container className={width}>{children}</Container>
      </main>
      <footer className="border-t border-zinc-200 bg-surface py-6 text-sm text-zinc-500 print:hidden">
        <Container className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex basis-full items-start gap-3">
            <FooterMark className="size-8" />
            <p className="text-xs leading-relaxed">{ACKNOWLEDGEMENT}</p>
          </div>
          <p>© {companyLine()}</p>
          <div className="flex flex-wrap items-center gap-5">
            <nav aria-label="Help" className="flex gap-5">
              <Link href="/faq" className="hover:text-brand-700">FAQ</Link>
              <Link href="/contact" className="hover:text-brand-700">Contact us</Link>
            </nav>
            <DisplaySettings />
          </div>
        </Container>
      </footer>
    </>
  );
}

/** Page title block used on every signed-in page. */
export function PageHeader({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl">{title}</h1>
        {intro && <p className="mt-2 max-w-2xl text-zinc-600">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

/** A white panel with an optional icon heading. */
export function Panel({ title, icon, children, className = "", id }: { title?: ReactNode; icon?: IconName; children: ReactNode; className?: string; id?: string }) {
  return (
    <section aria-labelledby={title && id ? id : undefined} className={`rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:p-6 ${className}`}>
      {title && (
        <h2 id={id} className="mb-4 flex items-center gap-2.5 text-lg font-semibold text-zinc-900">
          {icon && (
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Icon name={icon} />
            </span>
          )}
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
