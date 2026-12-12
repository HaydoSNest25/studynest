import Image from "next/image";
import { QuickSignOut } from "./app/quick-sign-out";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/modules/auth/server";
import { INTEREST_HREF, isPublicLaunch, publicStage } from "@/lib/public-site";
import { ButtonLink, Container } from "./ui";
import { MenuDetails } from "./app/menu-details";

export const NAV = [
  { href: "/rooms", label: "Find a Room" },
  { href: "/hosts", label: "Become a Host" },
  { href: "/students", label: "For Students" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

/** The main menu. Before launch (D-079) room search isn't public, so it's left out. */
export function siteNav(): readonly (typeof NAV)[number][] {
  return isPublicLaunch() ? NAV.filter((item) => item.href !== "/rooms") : NAV;
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" translate="no" className={`inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap font-display text-xl font-bold tracking-tight text-brand-700 ${className}`}>
      <Image src="/brand/studynest-mark.svg" alt="" width={40} height={40} priority />
      StudyNest
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-surface/90 backdrop-blur">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Container className="flex h-18 items-center justify-between gap-6 py-3">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-x-6 gap-y-1 xl:flex">
          {siteNav().filter((item) => item.href !== "/contact").map((item) => (
            <Link key={item.href} href={item.href} className="text-[15px] font-medium text-zinc-700 hover:text-brand-700">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-3 xl:ms-0">
          <div className="hidden items-center gap-3 lg:flex">
            <Suspense fallback={<SignedOutLinks />}>
              <AccountLinks />
            </Suspense>
          </div>
        </div>
        {/* Mobile menu: a native disclosure, works without JavaScript. */}
        <MenuDetails className="group xl:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full px-3 py-2 font-medium text-brand-700 ring-1 ring-brand-200 [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 stroke-current" fill="none" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" className="group-open:hidden" />
              <path d="M6 6l12 12M18 6 6 18" className="hidden group-open:block" />
            </svg>
            Menu
          </summary>
          <nav aria-label="Mobile" className="absolute inset-x-0 top-full border-b border-zinc-200 bg-surface shadow-lg">
            <Container className="flex flex-col py-4">
              {siteNav().map((item) => (
                <Link key={item.href} href={item.href} className="border-b border-zinc-100 py-3 text-lg font-medium">
                  {item.label}
                </Link>
              ))}
              <div className="flex flex-wrap gap-3 pt-4 lg:hidden">
                <Suspense fallback={<SignedOutButtons />}>
                  <AccountButtons />
                </Suspense>
              </div>
            </Container>
          </nav>
        </MenuDetails>
      </Container>
    </header>
  );
}

/** Where a signed-in person's own area is: their main role decides. */
function homeFor(roles: readonly string[]) {
  if (roles.includes("admin") || roles.includes("staff")) return { href: "/admin", label: "Admin" };
  if (roles.includes("host")) return { href: "/host", label: "Host Home" };
  if (roles.includes("student")) return { href: "/student", label: "My Home" };
  return { href: "/account", label: "My Account" };
}

// On the public site (D-079): Register Your Interest until sign-ups open, then Create Account
// only, and Sign In once login opens.
function SignedOutLinks() {
  const stage = publicStage();
  if (stage === "info") return <ButtonLink href={INTEREST_HREF} className="whitespace-nowrap px-5 py-2.5 text-[15px]">Register Your Interest</ButtonLink>;
  return (
    <>
      {stage === "open" && <Link href="/sign-in" className="whitespace-nowrap text-[15px] font-medium text-zinc-700 hover:text-brand-700">Sign In</Link>}
      <ButtonLink href="/sign-up" className="whitespace-nowrap px-5 py-2.5 text-[15px]">Create Account</ButtonLink>
    </>
  );
}

function SignedOutButtons() {
  const stage = publicStage();
  if (stage === "info") return <ButtonLink href={INTEREST_HREF} className="flex-1">Register Your Interest</ButtonLink>;
  return (
    <>
      <ButtonLink href="/sign-up" className="flex-1">Create Account</ButtonLink>
      {stage === "open" && <ButtonLink href="/sign-in" variant="secondary" className="flex-1">Sign In</ButtonLink>}
    </>
  );
}

function Initials({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
  return (
    <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initials}</span>
  );
}

/** Signed in: a clear way back to your own area, on every public page. */
async function AccountLinks() {
  const user = await getCurrentUser();
  if (!user) return <SignedOutLinks />;
  const home = homeFor(user.roles);
  return (
    <>
      <Link href={home.href} className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
        {home.label}
      </Link>
      <MenuDetails className="group relative">
        <summary className="flex cursor-pointer list-none items-center rounded-full p-0.5 ring-1 ring-zinc-200 hover:ring-brand-300 [&::-webkit-details-marker]:hidden">
          <Initials name={user.name} />
          <span className="sr-only">Your account menu</span>
        </summary>
        <div className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-zinc-200 bg-surface p-2 shadow-lg">
          <p className="truncate px-3 py-2 text-sm font-semibold text-zinc-900">{user.name}</p>
          <Link href={home.href} className="block rounded-lg px-3 py-2.5 text-[15px] font-medium text-zinc-700 hover:bg-zinc-50">{home.label}</Link>
          <Link href="/account" className="block rounded-lg px-3 py-2.5 text-[15px] font-medium text-zinc-700 hover:bg-zinc-50">Account and security</Link>
          <div className="mt-1 border-t border-zinc-200 pt-1"><QuickSignOut /></div>
        </div>
      </MenuDetails>
    </>
  );
}

async function AccountButtons() {
  const user = await getCurrentUser();
  if (!user) return <SignedOutButtons />;
  const home = homeFor(user.roles);
  return (
    <>
      <ButtonLink href={home.href} className="flex-1">{home.label}</ButtonLink>
      <ButtonLink href="/account" variant="secondary" className="flex-1">Account</ButtonLink>
      <div className="basis-full"><QuickSignOut /></div>
    </>
  );
}
