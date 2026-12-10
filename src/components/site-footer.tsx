import Link from "next/link";
import { Logo, NAV } from "./site-header";
import { Container } from "./ui";

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-white py-12">
      <Container className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-zinc-600">
            Managed student accommodation for regional NSW. Launching in 2027.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-3 text-sm">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-zinc-700 hover:text-brand-700">
              {item.label}
            </Link>
          ))}
          <Link href="/sign-in" className="text-zinc-700 hover:text-brand-700">Sign in</Link>
        </nav>
      </Container>
      <Container>
        <p className="mt-10 text-xs text-zinc-500">© StudyNest. Wagga Wagga, NSW.</p>
      </Container>
    </footer>
  );
}
