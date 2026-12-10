import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/site-header";
import { Container } from "@/components/ui";

export const metadata: Metadata = { title: "Hosting · StudyNest", robots: { index: false, follow: false } };

// Navigation only. Every page and action checks the host role itself.
export default function HostLayout({ children }: LayoutProps<"/host">) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white">
        <Container className="flex h-16 items-center justify-between gap-6">
          <Logo />
          <nav aria-label="Hosting" className="flex items-center gap-5 text-[15px] font-medium text-zinc-700">
            <Link href="/host" className="hover:text-brand-700">Your hosting</Link>
            <Link href="/account" className="hover:text-brand-700">Account</Link>
          </nav>
        </Container>
      </header>
      <main id="main" className="flex-1 bg-zinc-50 py-10">
        <Container className="max-w-3xl">{children}</Container>
      </main>
    </>
  );
}
