import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ReferenceLetter } from "@/components/reference-letter";
import { getDb } from "@/db";
import { referenceByShareCode } from "@/modules/stays/references";

// A reference letter opened with the student's private link. Never indexed.
export const metadata: Metadata = { title: "Reference Letter · StudyNest", robots: { index: false, follow: false } };

export default function SharedReference(props: PageProps<"/references/[code]">) {
  return (
    // translate="no": a private letter is never sent for translation (D-061).
    <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14" translate="no">
      <Suspense fallback={<div aria-busy className="h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Letter {...props} />
      </Suspense>
    </div>
  );
}

async function Letter({ params }: PageProps<"/references/[code]">) {
  await connection();
  const { code } = await params;
  const r = await referenceByShareCode(getDb(), code);
  if (!r) notFound();
  return (
    <>
      <h1 className="sr-only">Reference Letter for {r.studentName}</h1>
      <ReferenceLetter r={r} studentName={r.studentName} />
    </>
  );
}
