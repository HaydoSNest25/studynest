import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/app/icons";
import { Eyebrow, Heading, Lead, Section } from "@/components/ui";
import { SERVICE_GROUPS, telHref, URGENT, type Service } from "@/modules/support/services";

export const metadata: Metadata = {
  title: "Help and Support Services | StudyNest",
  description: "Free help lines and official bodies for students and hosts: renting rights, housing crisis, mental health, health, food, money, gambling and drugs.",
  alternates: { canonical: "/support" },
};

function ServiceCard({ s }: { s: Service }) {
  const internal = s.url?.startsWith("/");
  return (
    <li className="flex flex-col rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
      <p className="font-semibold text-zinc-900">{s.name}</p>
      <p className="mt-1 flex-1 text-sm text-zinc-600">{s.what}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {s.phone && (
          <a href={telHref(s.phone)} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">
            Call {s.phone}
          </a>
        )}
        {s.url && (internal ? (
          <Link href={s.url} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Open<Icon name="chevron" className="size-4" /></Link>
        ) : (
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
            Website<span className="sr-only"> for {s.name} (opens in a new tab)</span><Icon name="chevron" className="size-4" />
          </a>
        ))}
        {s.hours && <span className="text-xs font-medium text-zinc-600">{s.hours}</span>}
      </div>
    </li>
  );
}

export default function SupportPage() {
  return (
    <>
      <Section tone="tint">
        <Eyebrow>Help and support</Eyebrow>
        <Heading level={1}>Help When You Need It</Heading>
        <Lead className="mt-6">Free, confidential services for students and hosts, and the official bodies for renting in each state. StudyNest isn&apos;t linked to these services.</Lead>
      </Section>
      <Section>
        <div role="region" aria-labelledby="urgent-title" className="rounded-3xl border-2 border-red-200 bg-red-50 p-5 sm:p-6">
          <h2 id="urgent-title" className="flex items-center gap-2 font-display text-xl font-bold text-red-900"><Icon name="alert" className="size-5" />Need Help Right Now?</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {URGENT.map((s) => <ServiceCard key={s.name} s={s} />)}
          </ul>
        </div>
        <nav aria-label="Jump to" className="mt-8 flex flex-wrap gap-2">
          {SERVICE_GROUPS.map((g) => (
            <a key={g.id} href={`#${g.id}`} className="rounded-full px-3 py-1.5 text-sm font-semibold text-zinc-800 ring-1 ring-zinc-300 hover:bg-zinc-50">{g.title}</a>
          ))}
        </nav>
        <div className="mt-10 space-y-12">
          {SERVICE_GROUPS.map((g) => (
            <section key={g.id} id={g.id} aria-labelledby={`${g.id}-title`}>
              <h2 id={`${g.id}-title`} className="font-display text-2xl font-bold tracking-tight">{g.title}</h2>
              <p className="mt-1 text-zinc-600">{g.intro}</p>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.services.map((s) => <ServiceCard key={s.name} s={s} />)}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-12 text-sm text-zinc-600">Numbers and links checked December 2026. If one doesn&apos;t work, please <Link href="/contact" className="font-medium text-brand-700 underline">tell us</Link>.</p>
      </Section>
    </>
  );
}
