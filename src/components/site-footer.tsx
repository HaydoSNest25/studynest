// One footer for the whole platform (public site, student, host and admin areas), so
// the experience looks the same everywhere. Compact on purpose.
import { ACKNOWLEDGEMENT, COMPANY, formatAbn, SOCIAL } from "@/lib/company";
import Link from "next/link";
import { Logo, siteNav } from "./site-header";
import { DisplaySettings } from "./display-settings";
import { Container } from "./ui";

const EXTRA = [
  { href: "/about", label: "About" },
  { href: "/careers", label: "Careers" },
  { href: "/support", label: "Help and Support" },
  { href: "/cookies", label: "Cookies" },
];

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="border-t border-zinc-200 bg-surface print:hidden">
      <Container className={compact ? "py-6" : "py-8"}>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Logo className="text-lg [&_img]:size-9" />
            <p className="text-sm text-zinc-600">Search. Match. Move In.</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {(compact ? siteNav().filter((n) => n.href === "/faq" || n.href === "/contact") : siteNav()).map((item) => (
              <Link key={item.href} href={item.href} className="text-zinc-700 hover:text-brand-700">{item.label}</Link>
            ))}
            {EXTRA.map((item) => (
              <Link key={item.href} href={item.href} className="text-zinc-700 hover:text-brand-700">{item.label}</Link>
            ))}
            {SOCIAL.map((s) => (
              <a key={s.name} href={s.url} target="_blank" rel="noopener noreferrer me" className="text-zinc-700 hover:text-brand-700">
                {s.name}<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ))}
          </nav>
        </div>
        <div className="mt-5 flex flex-col gap-3 border-t border-zinc-200 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl space-y-1 text-xs leading-relaxed text-zinc-600">
            <p>{ACKNOWLEDGEMENT}</p>
            <p>© {COMPANY.legalName} · ABN {formatAbn(COMPANY.abn)}</p>
          </div>
          <DisplaySettings />
        </div>
      </Container>
    </footer>
  );
}
