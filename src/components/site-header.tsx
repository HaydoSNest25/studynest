import Image from "next/image";
import Link from "next/link";
import { ButtonLink, Container } from "./ui";

export const NAV = [
  { href: "/hosts", label: "Become a host" },
  { href: "/rooms", label: "Find a room" },
  { href: "/students", label: "For students" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-brand-700 ${className}`}>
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
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-[15px] font-medium text-zinc-700 hover:text-brand-700">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          <Link href="/sign-in" className="text-[15px] font-medium text-zinc-700 hover:text-brand-700">
            Sign in
          </Link>
          <ButtonLink href="/sign-up" className="px-5 py-2.5 text-[15px]">
            Create account
          </ButtonLink>
        </div>
        {/* Mobile menu: a native disclosure, works without JavaScript. */}
        <details className="group lg:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full px-3 py-2 font-medium text-brand-700 ring-1 ring-brand-200 [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 stroke-current" fill="none" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" className="group-open:hidden" />
              <path d="M6 6l12 12M18 6 6 18" className="hidden group-open:block" />
            </svg>
            Menu
          </summary>
          <nav aria-label="Mobile" className="absolute inset-x-0 top-full border-b border-zinc-200 bg-surface shadow-lg">
            <Container className="flex flex-col py-4">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="border-b border-zinc-100 py-3 text-lg font-medium">
                  {item.label}
                </Link>
              ))}
              <div className="flex gap-3 pt-4">
                <ButtonLink href="/sign-up" className="flex-1">Create account</ButtonLink>
                <ButtonLink href="/sign-in" variant="secondary" className="flex-1">Sign in</ButtonLink>
              </div>
            </Container>
          </nav>
        </details>
      </Container>
    </header>
  );
}
