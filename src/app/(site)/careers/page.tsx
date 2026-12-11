import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { Container, Eyebrow, Heading, Lead, Section } from "@/components/ui";
import { Icon } from "@/components/app/icons";
import { PhotoHero } from "@/components/photo-hero";
import { PhotoCredits } from "@/components/stock-photo";
import { PHOTOS } from "@/lib/photos";
import { openJobs } from "@/modules/careers/careers";

export const metadata: Metadata = {
  title: "Careers at StudyNest",
  description: "Help students across Australia find a safe, affordable place to live. See open roles at StudyNest and apply online.",
  alternates: { canonical: "/careers" },
};

export default function CareersPage() {
  return (
    <>
      <PhotoHero photo={PHOTOS.lectureBreak} accent="amber">
        <Eyebrow>Careers</Eyebrow>
        <Heading level={1}>Help students find somewhere good to live.</Heading>
        <Lead className="mt-6">
          We&apos;re a small Australian team building a fairer way for students, apprentices and trainees to find a room, and for
          hosts to share one. If that sounds like work you&apos;d enjoy, we&apos;d love to hear from you.
        </Lead>
      </PhotoHero>
      <Section>
        <Heading className="mb-6">Open roles</Heading>
        <Suspense fallback={<p className="text-zinc-600">Loading roles…</p>}>
          <Jobs />
        </Suspense>
      </Section>
      <Container className="pb-8"><PhotoCredits photos={[PHOTOS.lectureBreak]} /></Container>
    </>
  );
}

async function Jobs() {
  await connection();
  const jobs = await openJobs(getDb());
  if (jobs.length === 0) {
    return (
      <div className="max-w-2xl rounded-2xl border border-dashed border-zinc-300 p-8">
        <p className="mb-2 font-semibold">No open roles right now.</p>
        <p className="text-zinc-600">
          We post every role here first. If you&apos;d like to tell us about yourself anyway, <Link href="/contact" className="font-medium text-brand-700 underline">send us a message</Link>.
        </p>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {jobs.map((j) => (
        <li key={j.id}>
          <Link href={`/careers/${j.slug}`} className="group flex h-full flex-col rounded-2xl border border-zinc-200 bg-surface p-6 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg motion-reduce:transform-none">
            <span className="mb-2 text-sm font-medium text-brand-700">{j.workType} · {j.location}</span>
            <span className="mb-2 text-xl font-semibold group-hover:text-brand-700">{j.title}</span>
            <span className="flex-1 text-zinc-600">{j.summary}</span>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
              Read more and apply <Icon name="chevron" className="size-4" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
