import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getHostOnboarding, SECTIONS, type Section } from "@/modules/hosts/onboarding";
import { listProofs } from "@/modules/hosts/property-proofs";
import { ProofDocuments } from "../proofs/documents";
import { SECTION_INFO } from "../labels";
import { yesNoValue } from "@/components/fields";
import { SectionForm } from "./section-form";
import { BrandLoader } from "@/components/brand-loader";
import { StepShell } from "@/components/app/step-shell";
import { BUTTON } from "@/components/fields";
import { SECTION_ICONS } from "../labels";

export default function SectionPage(props: PageProps<"/host/[section]">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: PageProps<"/host/[section]">) {
  const me = await requireUser({ roles: ["host"] });
  const section = (await params).section as Section;
  if (!SECTIONS.includes(section)) notFound();
  const state = await getHostOnboarding(getDb(), me.id);
  if (!state.editable) redirect("/host");
  const h = state.host;
  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  // Current answers as form values (strings), so the form opens filled in.
  const defaults: Record<string, string> = {
    kind: str(h?.kind ?? "private_host"),
    organisationName: str(h?.organisationName),
    organisationAbn: str(h?.organisationAbn),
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
    confirm: h?.authorityConfirmedAt ? "on" : "",
    smokeAlarmsWorking: str(yesNoValue(h?.smokeAlarmsWorking)),
    bedroomExitSafe: str(yesNoValue(h?.bedroomExitSafe)),
    noKnownHazards: str(yesNoValue(h?.noKnownHazards)),
    insuranceChecked: str(yesNoValue(h?.insuranceChecked)),
    safetyNotes: str(h?.safetyNotes),
  };
  const info = SECTION_INFO[section];
  const query = await searchParams;
  const error = typeof query.error === "string" ? query.error.slice(0, 200) : null;
  // Documents come once the host has told us how they're allowed to host (D-016).
  const showDocuments = section === "permission" && h?.authority != null && h.authorityConfirmedAt != null;
  const proofs = showDocuments ? await listProofs(getDb(), me.id) : [];
  const steps = SECTIONS.map((k) => ({ key: k, title: SECTION_INFO[k].title, href: `/host/${k}`, done: state.sections[k], icon: SECTION_ICONS[k] }));
  return (
    <>
      <StepShell back={{ href: "/host", label: "Back to your hosting" }} steps={steps} current={section} why={info.why}>
        <SectionForm section={section} defaults={defaults} />
      </StepShell>
      {error && (
        <p role="alert" className="mx-auto mt-6 max-w-3xl rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>
      )}
      {showDocuments && (
        <div className="mx-auto max-w-3xl">
          <ProofDocuments groups={state.proofs} proofs={proofs} editable={state.editable} />
        </div>
      )}
      {showDocuments && (
        <div className="mx-auto mt-6 flex max-w-3xl flex-wrap gap-3">
          <Link href="/host/safety" className={BUTTON.primary}>
            Next: {SECTION_INFO.safety.title}
          </Link>
          <Link href="/host" className={BUTTON.secondary}>
            Back to your hosting
          </Link>
        </div>
      )}
    </>
  );
}
