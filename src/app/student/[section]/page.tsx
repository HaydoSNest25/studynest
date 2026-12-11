import { notFound } from "next/navigation";
import { Suspense } from "react";
import { yesNoValue } from "@/components/fields";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getStudentProfile, listCampuses, STUDENT_SECTIONS, type StudentSection } from "@/modules/students/profile";
import { STUDENT_SECTION_INFO } from "../labels";
import { StudentSectionForm } from "./section-form";
import { BrandLoader } from "@/components/brand-loader";
import { StepShell } from "@/components/app/step-shell";
import { STUDENT_SECTION_ICONS } from "../labels";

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
  const steps = STUDENT_SECTIONS.map((k) => ({
    key: k,
    title: STUDENT_SECTION_INFO[k].title,
    href: `/student/${k}`,
    done: state.sections[k],
    icon: STUDENT_SECTION_ICONS[k],
  }));
  return (
    <StepShell back={{ href: "/student", label: "Back to your profile" }} steps={steps} current={section} why={info.why}>
      <StudentSectionForm section={section} defaults={defaults} campuses={campuses} />
    </StepShell>
  );
}
