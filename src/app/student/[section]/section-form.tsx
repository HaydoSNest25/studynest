"use client";
import { useActionState } from "react";
import { Alert } from "@/components/form";
import { Checkboxes, Choice, Select, TextArea, TextField, YES_NO } from "@/components/fields";
import { STUDENT_SECTIONS, type StudentSection } from "@/modules/students/sections";
import { saveStudentProfileSection } from "../actions";
import { ACCESS_NEED } from "@/modules/access/labels";
import { RHYTHMS, STAY_TYPES, STUDY_TYPES, VIBES } from "../labels";

const primary = "rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50";
const secondary = "rounded-md px-5 py-2.5 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 disabled:opacity-50";

type Values = Record<string, string | string[]>;

export function StudentSectionForm({ section, defaults, campuses }: { section: StudentSection; defaults: Values; campuses: Record<string, string> }) {
  const isLast = STUDENT_SECTIONS.indexOf(section) === STUDENT_SECTIONS.length - 1;
  const [state, action, pending] = useActionState(saveStudentProfileSection.bind(null, section), null);
  const values: Values = state?.values ?? defaults;
  const v = (k: string) => (typeof values[k] === "string" ? (values[k] as string) : "");
  const errors = state?.fieldErrors ?? {};
  return (
    <form key={state?.attempt ?? 0} action={action} noValidate>
      {state && <Alert>{state.error}</Alert>}
      {section === "about" && (
        <>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <TextField name="givenName" label="First name" autoComplete="given-name" defaultValue={v("givenName")} error={errors.givenName} />
            <TextField name="familyName" label="Last name" autoComplete="family-name" defaultValue={v("familyName")} error={errors.familyName} />
          </div>
          <TextField name="phone" label="Mobile" type="tel" autoComplete="tel" hint="Only our team sees this, and your host once a stay is agreed." defaultValue={v("phone")} error={errors.phone} />
          <TextArea
            name="about"
            label="Introduce yourself to hosts"
            hint="A few sentences: where you're from, what you're studying, what you're like to live with. Hosts see this when you apply."
            maxLength={2000}
            defaultValue={v("about")}
            error={errors.about}
          />
          <label className="mb-1 flex items-start gap-2">
            <input type="checkbox" name="adult" defaultChecked={v("adult") === "on"} className="mt-1.5" aria-describedby={errors.adult ? "f-adult-error" : undefined} />
            <span>I&apos;m 18 or over.</span>
          </label>
          {errors.adult && <p id="f-adult-error" className="mb-4 text-sm text-red-700">{errors.adult}</p>}
          <div className="mb-4" />
        </>
      )}
      {section === "study" && (
        <>
          <Choice name="studyType" legend="What are you studying?" options={STUDY_TYPES} defaultValue={v("studyType")} error={errors.studyType} />
          {Object.keys(campuses).length > 0 && (
            <Select name="campusId" label="Campus" options={{ ...campuses, other: "Not listed: I'll type it below" }} defaultValue={v("campusId")} error={errors.campusId} />
          )}
          <TextField
            name="institution"
            label={Object.keys(campuses).length > 0 ? "Campus or workplace, if not listed" : "Where you'll study or do your placement"}
            hint="For example: Wagga Wagga Base Hospital, or TAFE NSW Wagga Wagga."
            maxLength={120}
            defaultValue={v("institution")}
            error={errors.institution}
          />
          <TextField name="course" label="Course or placement" maxLength={120} defaultValue={v("course")} error={errors.course} />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <TextField name="studyStartsOn" label="Starts" type="date" defaultValue={v("studyStartsOn")} error={errors.studyStartsOn} />
            <TextField name="studyEndsOn" label="Ends (if you know)" type="date" defaultValue={v("studyEndsOn")} error={errors.studyEndsOn} />
          </div>
        </>
      )}
      {section === "needs" && (
        <>
          <TextField name="preferredTown" label="Town you want to live in" maxLength={80} defaultValue={v("preferredTown")} error={errors.preferredTown} />
          <div className="grid gap-x-4 sm:grid-cols-3">
            <TextField name="budgetMaxCents" label="Most you can pay a week ($)" inputMode="numeric" hint="Including bills." defaultValue={v("budgetMaxCents")} error={errors.budgetMaxCents} />
            <TextField name="moveInFrom" label="Move in from" type="date" defaultValue={v("moveInFrom")} error={errors.moveInFrom} />
            <TextField name="stayWeeks" label="How many weeks" type="number" min={1} max={104} defaultValue={v("stayWeeks")} error={errors.stayWeeks} />
          </div>
          <Checkboxes
            name="accommodationTypes"
            legend="Types of place you'd consider"
            options={STAY_TYPES}
            defaultValue={Array.isArray(values.accommodationTypes) ? values.accommodationTypes : []}
            error={errors.accommodationTypes}
          />
          <Choice name="needsParking" legend="Do you need parking for a car?" options={YES_NO} defaultValue={v("needsParking")} error={errors.needsParking} />
          <Choice name="needsPrivateBathroom" legend="Do you need your own bathroom?" options={YES_NO} defaultValue={v("needsPrivateBathroom")} error={errors.needsPrivateBathroom} />
          <Choice name="needsFurnished" legend="Do you need the room furnished?" options={YES_NO} defaultValue={v("needsFurnished")} error={errors.needsFurnished} />
        </>
      )}
      {section === "living" && (
        <>
          <Choice name="smokes" legend="Do you smoke or vape?" options={YES_NO} defaultValue={v("smokes")} error={errors.smokes} />
          <TextField name="pet" label="Pet you'd bring (optional)" hint="Leave blank if none. Many hosts can't take pets." maxLength={200} defaultValue={v("pet")} error={errors.pet} />
          <Choice name="rhythm" legend="Your daily routine" options={RHYTHMS} defaultValue={v("rhythm")} error={errors.rhythm} />
          <Choice name="vibe" legend="The kind of home you'd like" options={VIBES} defaultValue={v("vibe")} error={errors.vibe} />
          <Checkboxes
            name="accessNeeds"
            legend="Access needs (optional)"
            hint="We'll match you with homes that have these, and hosts see them when you apply. An assistance animal is not counted as a pet."
            options={ACCESS_NEED}
            defaultValue={Array.isArray(values.accessNeeds) ? values.accessNeeds : []}
            error={errors.accessNeeds}
          />
          <TextArea
            name="accessibilityNeeds"
            label="Anything else a host should plan for? (optional)"
            hint="For example: a fridge shelf for medication. Share only what you're comfortable with."
            maxLength={500}
            rows={3}
            defaultValue={v("accessibilityNeeds")}
            error={errors.accessibilityNeeds}
          />
        </>
      )}
      {section === "emergency" && (
        <>
          <TextField name="emergencyName" label="Their name" autoComplete="off" maxLength={100} defaultValue={v("emergencyName")} error={errors.emergencyName} />
          <TextField name="emergencyPhone" label="Their phone" type="tel" autoComplete="off" defaultValue={v("emergencyPhone")} error={errors.emergencyPhone} />
          <TextField name="emergencyRelationship" label="Who they are to you" hint="For example: Mum, partner, guardian." maxLength={60} defaultValue={v("emergencyRelationship")} error={errors.emergencyRelationship} />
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
