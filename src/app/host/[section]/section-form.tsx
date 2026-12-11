"use client";
import { useActionState } from "react";
import { Alert } from "@/components/form";
import { SECTIONS, type Section } from "@/modules/hosts/sections";
import { saveHostSection } from "../actions";
import { Choice, Select, TextArea, TextField, YES_NO } from "@/components/fields";
import { AUTHORITY, PROPERTY_TYPES } from "../labels";

const primary = "rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50";
const secondary = "rounded-md px-5 py-2.5 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 disabled:opacity-50";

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
          <label className="mb-1 flex items-start gap-2">
            <input type="checkbox" name="confirm" defaultChecked={values.confirm === "on"} className="mt-1.5" aria-describedby={errors.confirm ? "f-confirm-error" : undefined} />
            <span>
              I confirm I have the legal right to offer a room in this home, including any landlord, strata, council or
              mortgage-holder permission it needs, and I&apos;ll tell StudyNest if that changes.
            </span>
          </label>
          {errors.confirm && <p id="f-confirm-error" className="mb-4 text-sm text-red-700">{errors.confirm}</p>}
          <div className="mb-4" />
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
      <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-5">
        {isLast ? (
          <button type="submit" name="then" value="exit" disabled={pending} className={primary}>
            {pending ? "Saving…" : "Save and finish"}
          </button>
        ) : (
          <>
            <button type="submit" name="then" value="continue" disabled={pending} className={primary}>
              {pending ? "Saving…" : "Save and continue"}
            </button>
            <button type="submit" name="then" value="exit" disabled={pending} className={secondary}>
              Save and exit
            </button>
          </>
        )}
      </div>
    </form>
  );
}
