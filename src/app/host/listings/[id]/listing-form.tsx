"use client";
import { useActionState, type ReactNode } from "react";
import { Alert } from "@/components/form";
import { Checkboxes, Choice, Select, TextArea, TextField, YES_NO } from "@/components/fields";
import { GUESTS } from "@/modules/listings/house-rules";
import { ACCESS_OFFER } from "@/modules/access/labels";
import { ACCOMMODATION_TYPES, BATHROOM, FURNISHING, KITCHEN, PARKING } from "../../labels";
import { saveListingForm } from "../actions";
import { shortStayRule } from "@/lib/state-rules";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 border-b border-zinc-100 pb-2 last:border-b-0">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function ListingForm({ id, defaults, maxPlaces }: { id: number; defaults: Record<string, string | string[]>; maxPlaces: number }) {
  const [state, action, pending] = useActionState(saveListingForm.bind(null, id), null);
  const all = state?.values ?? defaults;
  const v = Object.fromEntries(Object.entries(all).map(([k, x]) => [k, Array.isArray(x) ? "" : x])) as Record<string, string>;
  const accessFeatures = Array.isArray(all.accessFeatures) ? all.accessFeatures : [];
  const e = state?.fieldErrors ?? {};
  // The short-stay number depends on the room's state, from its saved postcode (D-039).
  const stayRule = shortStayRule(v.postcode || null);
  return (
    <form key={state?.attempt ?? 0} action={action} noValidate>
      {state && <Alert>{state.error}</Alert>}
      <p className="mb-6 text-sm text-zinc-600">You can save part-way and come back later.</p>

      <Group title="The place">
        <Choice name="accommodationType" legend="What are you offering?" options={ACCOMMODATION_TYPES} defaultValue={v.accommodationType} error={e.accommodationType} />
        <TextField name="title" label="Headline" hint="For example: Quiet furnished room near the hospital." maxLength={80} defaultValue={v.title} error={e.title} />
        <TextArea name="description" label="Description" hint="What the room and home are like, and what's nearby. At least 80 characters. Don't include your street address." maxLength={4000} defaultValue={v.description} error={e.description} />
        <TextField name="studentPlaces" label="How many students can stay?" type="number" min={1} max={maxPlaces} hint={`Up to ${maxPlaces} students in total across all your listings.`} defaultValue={v.studentPlaces || "1"} error={e.studentPlaces} />
      </Group>

      <Group title="Where">
        <TextField name="streetAddress" label="Street address" autoComplete="street-address" hint="Private. Only shared with a student once a stay is agreed." maxLength={200} defaultValue={v.streetAddress} error={e.streetAddress} />
        <div className="grid gap-x-4 sm:grid-cols-3">
          <TextField name="suburb" label="Suburb" autoComplete="address-level2" defaultValue={v.suburb} error={e.suburb} />
          <TextField name="town" label="Town" defaultValue={v.town} error={e.town} />
          <TextField name="postcode" label="Postcode" autoComplete="postal-code" inputMode="numeric" maxLength={4} defaultValue={v.postcode} error={e.postcode} />
        </div>
        <TextArea name="nearby" label="What's nearby? (optional)" hint="Distance to campus, hospital or TAFE, bus routes, shops." rows={3} maxLength={1000} defaultValue={v.nearby} error={e.nearby} />
      </Group>

      <Group title="Price">
        <TextField name="weeklyPrice" label="Weekly price per student ($)" inputMode="decimal" hint="For example 250." defaultValue={v.weeklyPrice} error={e.weeklyPrice} />
        <Choice name="billsIncluded" legend="Are bills (power, water, internet) included?" options={YES_NO} defaultValue={v.billsIncluded} error={e.billsIncluded} />
        <TextField name="otherCharges" label="Any other charges? (optional)" hint="Everything a student pays must be shown up front." maxLength={500} defaultValue={v.otherCharges} error={e.otherCharges} />
      </Group>

      <Group title="Features">
        <Select name="furnishing" label="Furniture" options={FURNISHING} defaultValue={v.furnishing} error={e.furnishing} />
        <Select name="bathroom" label="Bathroom" options={BATHROOM} defaultValue={v.bathroom} error={e.bathroom} />
        <Select name="kitchen" label="Kitchen" options={KITCHEN} defaultValue={v.kitchen} error={e.kitchen} />
        <Select name="parking" label="Parking" options={PARKING} defaultValue={v.parking} error={e.parking} />
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Choice name="laundry" legend="Laundry access?" options={YES_NO} defaultValue={v.laundry} error={e.laundry} />
          <Choice name="internet" legend="Wi-Fi or internet?" options={YES_NO} defaultValue={v.internet} error={e.internet} />
        </div>
        <Checkboxes
          name="accessFeatures"
          legend="Access features (tick all that are true)"
          hint="Students who need these can search for them. Only tick what's really there."
          options={ACCESS_OFFER}
          defaultValue={accessFeatures}
          error={e.accessFeatures}
        />
        <TextArea name="accessibility" label="More about access (optional)" hint="Steps, ramps, door widths, rails." rows={3} maxLength={1000} defaultValue={v.accessibility} error={e.accessibility} />
      </Group>

      <Group title="Dates and stay length">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <TextField name="availableFrom" label="Available from" type="date" defaultValue={v.availableFrom} error={e.availableFrom} />
          <TextField name="availableTo" label="Available until (optional)" type="date" defaultValue={v.availableTo} error={e.availableTo} />
          <TextField name="minWeeks" label="Shortest stay (weeks)" type="number" min={1} max={104} defaultValue={v.minWeeks} error={e.minWeeks} />
          <TextField name="maxWeeks" label="Longest stay (weeks, optional)" type="number" min={1} max={104} defaultValue={v.maxWeeks} error={e.maxWeeks} />
        </div>
        <TextField
          name="straNumber"
          label={stayRule ? `${stayRule.label} (for stays of 13 weeks or less)` : "Short-stay registration number"}
          hint={stayRule ? `${stayRule.hint} Like ${stayRule.example}.` : "Rooms in this state don't need a short-stay registration number, so leave this blank."}
          maxLength={30}
          defaultValue={v.straNumber}
          error={e.straNumber}
        />
      </Group>

      <Group title="House rules">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Choice name="petsAllowed" legend="Can students bring a pet?" options={YES_NO} defaultValue={v.petsAllowed} error={e.petsAllowed} />
          <Choice name="smokingAllowed" legend="Is smoking allowed outside?" options={YES_NO} defaultValue={v.smokingAllowed} error={e.smokingAllowed} />
        </div>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <TextField name="quietFrom" label="Quiet hours start (optional)" type="time" defaultValue={v.quietFrom} error={e.quietFrom} />
          <TextField name="quietTo" label="Quiet hours end (optional)" type="time" defaultValue={v.quietTo} error={e.quietTo} />
        </div>
        <Select name="guests" label="Guests (optional)" options={GUESTS} defaultValue={v.guests} error={e.guests} />
        <TextField
          name="curfew"
          label="Curfew (optional, rooms in your home only)"
          hint="Home-by time, 9pm or later. Not allowed for granny flats or self-contained places. Students are adults, and strict curfews put many of them off, so only set one if it really matters."
          type="time"
          defaultValue={v.curfew}
          error={e.curfew}
        />
        <TextArea name="houseRules" label="Other house rules (optional)" hint="Shared chores, kitchen times, anything else. These go into the agreement." rows={3} maxLength={2000} defaultValue={v.houseRules} error={e.houseRules} />
      </Group>

      <button type="submit" disabled={pending} className="rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
