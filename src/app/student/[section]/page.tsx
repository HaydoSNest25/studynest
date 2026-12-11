import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { yesNoValue } from "@/components/fields";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getStudentProfile, listCampuses, STUDENT_SECTIONS, type StudentSection } from "@/modules/students/profile";
import { STUDENT_SECTION_INFO } from "../labels";
import { StudentSectionForm } from "./section-form";
import { BrandLoader } from "@/components/brand-loader";

export default function StudentSectionPage(props: PageProps<"/student/[section]">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params }: PageProps<"/student/[section]">) {
  const me = await requireUser({ roles: ["student"] });
  const section = (await params).section as StudentSection;
  if (!STUDENT_SECTIONS.includes(section)) notFound();
  const db = getDb();
  const [state, campusRows] = await Promise.all([getStudentProfile(db, me.id), section === "study" ? listCampuses(db) : Promise.resolve([])]);
  const s = state.student;
  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  const defaults: Record<string, string | string[]> = {
    givenName: str(state.personal.givenName),
    familyName: str(state.personal.familyName),
    phone: str(state.personal.phone),
    about: str(s?.about),
    adult: s?.adultConfirmedAt ? "on" : "",
    studyType: str(s?.studyType),
    campusId: s?.campusId ? String(s.campusId) : s?.institution ? "other" : "",
    institution: str(s?.institution),
    course: str(s?.course),
    studyStartsOn: str(s?.studyStartsOn),
    studyEndsOn: str(s?.studyEndsOn),
    preferredTown: str(s?.preferredTown ?? state.campus?.town),
    budgetMaxCents: s?.budgetMaxCents ? String(s.budgetMaxCents / 100) : "",
    moveInFrom: str(s?.moveInFrom),
    stayWeeks: str(s?.stayWeeks),
    accommodationTypes: s?.accommodationTypes ?? [],
    needsParking: str(yesNoValue(s?.needsParking)),
    needsPrivateBathroom: str(yesNoValue(s?.needsPrivateBathroom)),
    needsFurnished: str(yesNoValue(s?.needsFurnished)),
    smokes: str(yesNoValue(s?.smokes)),
    pet: str(s?.pet),
    rhythm: str(s?.rhythm),
    vibe: str(s?.vibe),
    accessNeeds: s?.accessNeeds ?? [],
    accessibilityNeeds: str(s?.accessibilityNeeds),
    emergencyName: str(s?.emergencyName),
    emergencyPhone: str(s?.emergencyPhone),
    emergencyRelationship: str(s?.emergencyRelationship),
  };
  const campuses = Object.fromEntries(campusRows.map((c) => [String(c.id), `${c.institution}, ${c.name} (${c.town})`]));
  const info = STUDENT_SECTION_INFO[section];
  const step = STUDENT_SECTIONS.indexOf(section);
  return (
    <>
      <Link href="/student" className="text-sm text-brand-700 underline">Back to your profile</Link>
      <p className="mt-4 text-sm font-medium text-zinc-500">Step {step + 1} of {STUDENT_SECTIONS.length}</p>
      <div className="mt-2 flex gap-1.5" aria-hidden>
        {STUDENT_SECTIONS.map((x, i) => (
          <span key={x} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand-600" : "bg-zinc-200"}`} />
        ))}
      </div>
      <h1 className="mt-4 mb-2 font-display text-3xl font-bold tracking-tight">{info.title}</h1>
      <p className="mb-6 text-zinc-600"><strong>Why we ask:</strong> {info.why}</p>
      <div className="rounded-xl border border-zinc-200 bg-surface p-6">
        <StudentSectionForm section={section} defaults={defaults} campuses={campuses} />
      </div>
    </>
  );
}
