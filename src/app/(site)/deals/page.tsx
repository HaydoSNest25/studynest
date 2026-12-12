import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { Icon } from "@/components/app/icons";
import { Container, Eyebrow, Heading, Lead, Section } from "@/components/ui";
import { activePartners, PARTNER_CATEGORIES, type PartnerCategory } from "@/modules/marketing/marketing";

export const metadata: Metadata = {
  title: "Student Deals | StudyNest",
  description: "Offers from StudyNest partners for moving, insurance, internet, furniture and more. Some are affiliate links.",
  alternates: { canonical: "/deals" },
};

export default function DealsPage() {
  return (
    <Section>
      <Container className="max-w-4xl">
        <Eyebrow>Student deals</Eyebrow>
        <Heading level={1}>Help with the Move and the Stuff Around It</Heading>
        <Lead className="mt-4">Offers from businesses we work with, for the things you need when you move for study.</Lead>
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>How we&apos;re paid:</strong> some of these are affiliate links, so StudyNest may be paid if you sign up or buy. Partners can&apos;t pay to change which rooms
          you see, and the offer terms are the partner&apos;s own, so check them before you sign up.
        </p>
        <Suspense fallback={null}>
          <Deals />
        </Suspense>
      </Container>
    </Section>
  );
}

async function Deals() {
  await connection();
  const deals = await activePartners(getDb());
  if (deals.length === 0) {
    return <p className="mt-10 rounded-3xl border border-dashed border-zinc-300 p-10 text-center text-zinc-600">There are no deals right now. Check back closer to moving time.</p>;
  }
  const groups = new Map<PartnerCategory, typeof deals>();
  for (const d of deals) groups.set(d.category, [...(groups.get(d.category) ?? []), d]);
  return (
    <div className="mt-10 space-y-10">
      {[...groups].map(([category, list]) => (
        <section key={category} aria-labelledby={`cat-${category}`}>
          <h2 id={`cat-${category}`} className="mb-4 text-xl font-bold">{PARTNER_CATEGORIES[category]}</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {list.map((d) => (
              <li key={d.slug} className="flex flex-col rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
                <p className="font-semibold">{d.partner}</p>
                <p className="mt-1 flex-1 text-zinc-700">{d.blurb}</p>
                <a href={`/go/${d.slug}`} target="_blank" rel="sponsored noopener" className="mt-4 inline-flex items-center gap-1 self-start rounded-full border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                  Go to {d.partner}
                  <Icon name="chevron" className="size-4" />
                  <span className="sr-only"> (affiliate link, opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
