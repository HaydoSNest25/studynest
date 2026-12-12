"use client";
import { useActionState } from "react";
import { Alert } from "@/components/form";
import { SECTIONS, type Section } from "@/modules/hosts/sections";
import { saveHostSection } from "../actions";
import { BUTTON, Choice, Consent, Select, TextArea, TextField, YES_NO } from "@/components/fields";
import { AUTHORITY, HOST_KINDS, PROPERTY_TYPES } from "../labels";

const { primary, secondary } = BUTTON;

export function SectionForm({ section, defaults }: { section: Section; defaults: Record<string, string> }) {
  // The first button is the form's default, so pressing Enter carries on to the next section.
  const isLast = SECTIONS.indexOf(section) === SECTIONS.length - 1;
  const [state, action, pending] = useActionState(saveHostSection.bind(null, section), null);
  const values = state?.values ?? defaults;
  const errors = state?.fieldErrors ?? {};
  // The key remounts the form after a failed save, so it shows what was typed.
  return (
    <form key={state?.attempt ?? 0} action={action} noValidate>
      {state && <Alert>{state.error}</Alert>}
      {section === "about" && (
        <>
          <Select name="kind" label="Who is hosting?" options={HOST_KINDS} defaultValue={values.kind} error={errors.kind} />
          <TextField
            name="organisationName"
            label="Organisation name (organisations only)"
            hint="Students see this name. Leave blank if you're hosting as a person. Organisations: the contact person below is who our team deals with."
            autoComplete="organization"
            maxLength={120}
            defaultValue={values.organisationName}
            error={errors.organisationName}
          />
          <TextField
            name="organisationAbn"
            label="Organisation ABN (organisations only)"
            hint="We check it on ABN Lookup. Organisations prove who they are with their ABN and documents instead of a personal photo ID."
            inputMode="numeric"
            maxLength={14}
            defaultValue={values.organisationAbn}
            error={errors.organisationAbn}
          />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <TextField name="givenName" label="First name" autoComplete="given-name" defaultValue={values.givenName} error={errors.givenName} />
            <TextField name="familyName" label="Last name" autoComplete="family-name" defaultValue={values.familyName} error={errors.familyName} />
          </div>
          <TextField name="phone" label="Mobile or phone" type="tel" autoComplete="tel" hint="Only our team sees this." defaultValue={values.phone} error={errors.phone} />
          <div className="grid gap-x-4 sm:grid-cols-3">
            <TextField name="town" label="Town" defaultValue={values.town} error={errors.town} />
            <TextField name="suburb" label="Suburb" autoComplete="address-level2" defaultValue={values.suburb} error={errors.suburb} />
            <TextField name="postcode" label="Postcode" autoComplete="postal-code" inputMode="numeric" maxLength={4} defaultValue={values.postcode} error={errors.postcode} />
          </div>
          <TextArea
            name="about"
            label="Introduce yourself to students"
            hint="A few sentences: who you are, your household, what your home is like. Students will see this. Don't include your street address."
            maxLength={2000}
            defaultValue={values.about}
            error={errors.about}
          />
        </>
      )}
      {section === "home" && (
        <>
          <Select name="propertyType" label="Type of home" options={PROPERTY_TYPES} defaultValue={values.propertyType} error={errors.propertyType} />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <TextField name="adultsInHome" label="Adults living there (including you)" type="number" min={1} max={20} defaultValue={values.adultsInHome} error={errors.adultsInHome} />
            <TextField name="childrenInHome" label="Children under 18 living there" type="number" min={0} max={20} defaultValue={values.childrenInHome} error={errors.childrenInHome} />
          </div>
          <TextField name="petsInHome" label="Pets (optional)" hint="For example: one friendly dog, two cats." maxLength={200} defaultValue={values.petsInHome} error={errors.petsInHome} />
          <Choice name="smokingInHome" legend="Does anyone smoke or vape inside the home?" options={YES_NO} defaultValue={values.smokingInHome} error={errors.smokingInHome} />
        </>
      )}
      {section === "permission" && (
        <>
          <Choice name="authority" legend="Which describes you?" options={AUTHORITY} defaultValue={values.authority} error={errors.authority} />
          <Consent name="confirm" defaultChecked={values.confirm === "on"} error={errors.confirm}>
            I confirm I have the legal right to offer a room in this home, including any landlord, strata, council or
            mortgage-holder permission it needs, and I&apos;ll tell StudyNest if that changes.
          </Consent>
        </>
      )}
      {section === "safety" && (
        <>
          <Choice name="smokeAlarmsWorking" legend="Are there working smoke alarms on every level of the home?" options={YES_NO} defaultValue={values.smokeAlarmsWorking} error={errors.smokeAlarmsWorking} />
          <Choice name="bedroomExitSafe" legend="Can the student's bedroom be left quickly in an emergency (a door and a window that opens)?" options={YES_NO} defaultValue={values.bedroomExitSafe} error={errors.bedroomExitSafe} />
          <Choice name="noKnownHazards" legend="Is the home free of known hazards, such as faulty wiring, gas problems or an unfenced pool?" options={YES_NO} defaultValue={values.noKnownHazards} error={errors.noKnownHazards} />
          <Choice name="insuranceChecked" legend="Have you checked with your home insurer that hosting a student is covered?" options={YES_NO} defaultValue={values.insuranceChecked} error={errors.insuranceChecked} />
          <TextArea name="safetyNotes" label="Anything to explain? (required if you answered no)" maxLength={1000} rows={3} defaultValue={values.safetyNotes} error={errors.safetyNotes} />
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-6">
        {isLast ? (
          <button type="submit" name="then" value="exit" disabled={pending} className={primary}>
            {pending ? "Saving…" : "Save and Finish"}
          </button>
        ) : (
          <>
            <button type="submit" name="then" value="continue" disabled={pending} className={primary}>
              {pending ? "Saving…" : "Save and Continue"}
            </button>
            <button type="submit" name="then" value="exit" disabled={pending} className={secondary}>
              Save and Exit
            </button>
          </>
        )}
      </div>
    </form>
  );
}
