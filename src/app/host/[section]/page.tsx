import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getHostOnboarding, SECTIONS, type Section } from "@/modules/hosts/onboarding";
import { SECTION_INFO } from "../labels";
import { yesNoValue } from "../fields";
import { SectionForm } from "./section-form";

export default function SectionPage(props: PageProps<"/host/[section]">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params }: PageProps<"/host/[section]">) {
  const me = await requireUser({ roles: ["host"] });
  const section = (await params).section as Section;
  if (!SECTIONS.includes(section)) notFound();
  const state = await getHostOnboarding(getDb(), me.id);
  if (!state.editable) redirect("/host");
  const h = state.host;
  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  // Current answers as form values (strings), so the form opens filled in.
  const defaults: Record<string, string> = {
    givenName: str(state.personal.givenName),
    familyName: str(state.personal.familyName),
    phone: str(state.personal.phone),
    town: str(h?.town),
    suburb: str(h?.suburb),
    postcode: str(h?.postcode),
    about: str(h?.about),
    propertyType: str(h?.propertyType),
    adultsInHome: str(h?.adultsInHome),
    childrenInHome: str(h?.childrenInHome),
    petsInHome: str(h?.petsInHome),
    smokingInHome: str(yesNoValue(h?.smokingInHome)),
    authority: str(h?.authority),
    smokeAlarmsWorking: str(yesNoValue(h?.smokeAlarmsWorking)),
    bedroomExitSafe: str(yesNoValue(h?.bedroomExitSafe)),
    noKnownHazards: str(yesNoValue(h?.noKnownHazards)),
    insuranceChecked: str(yesNoValue(h?.insuranceChecked)),
    safetyNotes: str(h?.safetyNotes),
  };
  const info = SECTION_INFO[section];
  return (
    <>
      <Link href="/host" className="text-sm text-brand-700 underline">Back to your hosting</Link>
      <p className="mt-4 text-sm font-medium text-zinc-500">
        Step {SECTIONS.indexOf(section) + 1} of {SECTIONS.length}
      </p>
      <div className="mt-2 flex gap-1.5" aria-hidden>
        {SECTIONS.map((s, i) => (
          <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= SECTIONS.indexOf(section) ? "bg-brand-600" : "bg-zinc-200"}`} />
        ))}
      </div>
      <h1 className="mt-4 mb-2 font-display text-3xl font-bold tracking-tight">{info.title}</h1>
      <p className="mb-6 text-zinc-600"><strong>Why we ask:</strong> {info.why}</p>
      <div className="rounded-xl border border-zinc-200 bg-surface p-6">
        <SectionForm section={section} defaults={defaults} />
      </div>
    </>
  );
}
