import { ACKNOWLEDGEMENT, COMPANY, formatAbn, formatAcn } from "@/lib/company";
import Link from "next/link";
import { Logo, NAV } from "./site-header";
import { DisplaySettings } from "./display-settings";
import { Container } from "./ui";
import { FooterMark } from "./footer-mark";

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-surface py-12">
      <Container className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-zinc-600">
            Search. Match. Move In. Student rooms across Australia, launching in 2027.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-3 text-sm">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-zinc-700 hover:text-brand-700">
              {item.label}
            </Link>
          ))}
          <Link href="/sign-in" className="text-zinc-700 hover:text-brand-700">Sign in</Link>
          <Link href="/support" className="text-zinc-700 hover:text-brand-700">Help and support</Link>
          <Link href="/cookies" className="text-zinc-700 hover:text-brand-700">Cookies</Link>
        </nav>
      </Container>
      <Container>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex max-w-3xl items-start gap-3">
            <FooterMark />
            <p className="text-sm leading-relaxed text-zinc-600">{ACKNOWLEDGEMENT}</p>
          </div>
          <p className="text-xs text-zinc-500">© {COMPANY.legalName} · ABN {formatAbn(COMPANY.abn)} · ACN {formatAcn(COMPANY.acn)} · Wagga Wagga, NSW</p>
          <DisplaySettings />
        </div>
      </Container>
    </footer>
  );
}
