import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { Eyebrow, Heading, Section } from "@/components/ui";
import { openJobBySlug } from "@/modules/careers/careers";
import { ApplyForm } from "./apply-form";

export async function generateMetadata({ params }: PageProps<"/careers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  const job = await openJobBySlug(getDb(), slug).catch(() => null);
  if (!job) return { title: "Careers at StudyNest" };
  return { title: `${job.title} | Careers at StudyNest`, description: job.summary, alternates: { canonical: `/careers/${job.slug}` } };
}

export default function JobPage(props: PageProps<"/careers/[slug]">) {
  return (
    <Suspense fallback={<Section><p className="text-zinc-600">Loading…</p></Section>}>
      <Job {...props} />
    </Suspense>
  );
}

/** Blank line = new paragraph; lines starting "- " = bullet points. Plain text only. */
function Description({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-4 text-lg leading-relaxed text-zinc-700">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-•*]\s+/.test(l))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-6">
              {lines.map((l, j) => <li key={j}>{l.replace(/^\s*[-•*]\s+/, "")}</li>)}
            </ul>
          );
        }
        return <p key={i} className="whitespace-pre-line">{b}</p>;
      })}
    </div>
  );
}

async function Job({ params }: PageProps<"/careers/[slug]">) {
  const { slug } = await params;
  await connection();
  const job = await openJobBySlug(getDb(), slug);
  if (!job) notFound();
  const closes = job.closesOn ? new Date(`${job.closesOn}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <>
      <Section tone="tint">
        <Link href="/careers" className="mb-4 inline-block text-sm font-medium text-brand-700 underline">All open roles</Link>
        <Eyebrow>{job.workType} · {job.location}</Eyebrow>
        <Heading level={1}>{job.title}</Heading>
        <p className="mt-4 max-w-2xl text-xl text-zinc-700">{job.summary}</p>
        {closes && <p className="mt-4 text-sm font-medium text-zinc-700">Applications close {closes}</p>}
      </Section>
      <Section>
        <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr]">
          <Description text={job.description} />
          <div className="h-fit rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm lg:sticky lg:top-24">
            <h2 className="mb-4 text-xl font-semibold">Apply for This Role</h2>
            <ApplyForm slug={job.slug} title={job.title} />
          </div>
        </div>
      </Section>
    </>
  );
}
