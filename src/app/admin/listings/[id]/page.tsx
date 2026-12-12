import Link from "next/link";
import { AssignBox } from "../../tasks/task-ui";
import { houseRuleLines } from "@/modules/listings/house-rules";
import { ACCESS_OFFER } from "@/modules/access/labels";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireStaff } from "@/modules/auth/server";
import { getListingForReview } from "@/modules/listings/listings";
import { listPhotos } from "@/modules/photos/listing-photos";
import { AreaMap } from "@/components/maps/area-map";
import { approximateArea } from "@/modules/maps/maps";
import { mapsBrowserKey } from "@/modules/maps/server";
import { ACCOMMODATION_TYPES, BATHROOM, FURNISHING, KITCHEN, LISTING_STATUS, PARKING, STATUS_INFO } from "../../../host/labels";
import { finishSpotCheckAction, reviewListingApplication, spotCheckChangesAction } from "../../actions";
import { autoApprovalChecks } from "@/modules/listings/auto-approve";
import { AdminPage, Badge, Notice, sydney } from "../../ui";
import { BrandLoader } from "@/components/brand-loader";

const yesNo = (v: boolean | null | undefined) => (v == null ? "—" : v ? "Yes" : "No");
const box = "rounded-xl border border-zinc-200 bg-surface p-6";

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="whitespace-pre-wrap">{children ?? "—"}</dd>
    </div>
  );
}

export default function ListingReviewPage(props: PageProps<"/admin/listings/[id]">) {
  return (
    <AdminPage title="Listing" actions={<Link href="/admin/listings" className="text-sm text-brand-700 underline">Back to listings</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Detail {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Detail({ params, searchParams }: PageProps<"/admin/listings/[id]">) {
  const me = await requireStaff("listings");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const mapsKey = mapsBrowserKey();
  const row = await getListingForReview(getDb(), id);
  if (!row) notFound();
  const l = row.listing;
  const status = LISTING_STATUS[l.status];
  const isOwn = l.hostId === me.id;
  const photos = await listPhotos(getDb(), l.id);
  const auto = l.status === "submitted" ? await autoApprovalChecks(getDb(), l.id) : null;
  return (
    <div className="max-w-3xl space-y-6">
      <Notice searchParams={await searchParams} />
      <div className={box}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Badge tone={status.tone}>{status.label}</Badge>
          <span className="text-sm text-zinc-500">#{l.id}{l.submittedAt ? ` · sent ${sydney(l.submittedAt)}` : ""}</span>
        </div>
        <h2 className="mb-1 text-xl font-semibold">{l.title || "Untitled listing"}</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Host: <Link className="text-brand-700 underline" href={`/admin/hosts/${encodeURIComponent(l.hostId)}`}>{row.hostName}</Link>{" "}
          ({row.hostStatus ? STATUS_INFO[row.hostStatus].label : "no host details"})
        </p>
        <p className="mb-6 whitespace-pre-wrap leading-relaxed">{l.description}</p>
        {photos.length === 0 ? (
          <p className="mb-6 text-sm text-zinc-500">No photos.</p>
        ) : (
          <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p, i) => (
              <li key={p.id}>
                <a href={`/api/listing-photos/${p.id}`} target="_blank" rel="noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/listing-photos/${p.id}`} alt={`Photo ${i + 1}`} width={p.width} height={p.height} className="aspect-[4/3] w-full rounded-lg object-cover" loading="lazy" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <dl className="grid gap-3 sm:grid-cols-2">
          <Item label="Type">{l.accommodationType ? ACCOMMODATION_TYPES[l.accommodationType] : null}</Item>
          <Item label="Student places">{l.studentPlaces}</Item>
          <Item label="Street address (private)">{l.streetAddress}</Item>
          <Item label="Area">{[l.suburb, l.town, l.postcode].filter(Boolean).join(", ") || null}</Item>
          <Item label="Weekly price">{l.weeklyPriceCents ? formatAud(l.weeklyPriceCents) : null}</Item>
          <Item label="Bills included">{yesNo(l.billsIncluded)}</Item>
          <Item label="Other charges">{l.otherCharges}</Item>
          <Item label="Furniture">{l.furnishing ? FURNISHING[l.furnishing] : null}</Item>
          <Item label="Bathroom">{l.bathroom ? BATHROOM[l.bathroom] : null}</Item>
          <Item label="Kitchen">{l.kitchen ? KITCHEN[l.kitchen] : null}</Item>
          <Item label="Parking">{l.parking ? PARKING[l.parking] : null}</Item>
          <Item label="Laundry / internet">{yesNo(l.laundry)} / {yesNo(l.internet)}</Item>
          <Item label="Available">{l.availableFrom ?? "—"}{l.availableTo ? ` to ${l.availableTo}` : ""}</Item>
          <Item label="Stay length (weeks)">{l.minWeeks ?? "—"}{l.maxWeeks ? ` to ${l.maxWeeks}` : "+"}</Item>
          <Item label="Pets / smoking outside">{yesNo(l.petsAllowed)} / {yesNo(l.smokingAllowed)}</Item>
          <Item label="Access features">{l.accessFeatures?.length ? l.accessFeatures.map((a) => ACCESS_OFFER[a]).join(", ") : null}</Item>
          <Item label="Accessibility">{l.accessibility}</Item>
          <Item label="Nearby">{l.nearby}</Item>
          <Item label="House rules">{houseRuleLines(l).join(" ") || null}</Item>
        </dl>
        {l.accommodationType && l.accommodationType !== "room_in_home" && (
          <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {l.accommodationType === "granny_flat" || l.accommodationType === "self_contained"
              ? "Granny flat or self-contained: offers use the residential tenancy agreement for the state, with any bond lodged with the state's bond authority and rent paid weekly (D-075). Check it really is separate from the host's home."
              : "Boarding house or student residence: offers use the occupancy agreement, with the organisation's own terms if it added them (D-075). Check its registration before approving."}
          </p>
        )}
        {l.reviewNote && <p className="mt-4 text-sm text-zinc-600">Last note to host: {l.reviewNote}</p>}
      </div>

      {mapsKey && (
        <div className={box}>
          <h2 className="mb-1 font-semibold">On the Map</h2>
          {l.latitude != null && l.longitude != null ? (
            <>
              <p className="mb-3 text-sm text-zinc-600">
                The small dot is the exact address (staff only). The large circle is the area students will see.
              </p>
              <AreaMap
                area={approximateArea({ lat: l.latitude, lng: l.longitude })}
                exact={{ lat: l.latitude, lng: l.longitude }}
                label="Map of the listing's location"
              />
            </>
          ) : (
            <p className="text-sm text-amber-800">
              {l.geocodedAddress ? "Google couldn't find this address. Check it with the host." : "Not placed on the map yet (it's looked up when the host saves the address)."}
            </p>
          )}
        </div>
      )}

      {l.spotCheckPending && l.status === "approved" && !isOwn && (
        <section className={`${box} border-amber-300`} aria-labelledby="spot">
          <h2 id="spot" className="mb-1 font-semibold">Spot Check</h2>
          <p className="mb-4 text-sm text-zinc-600">
            This room passed every automatic check and went live{l.autoApprovedAt ? ` on ${sydney(l.autoApprovedAt)}` : ""}. It was picked for a spot check.
            Look over the photos and text above. Photos aren&apos;t checked automatically.
          </p>
          <form action={finishSpotCheckAction} className="mb-4">
            <input type="hidden" name="id" value={l.id} />
            <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">All Good, Spot Check Done</button>
          </form>
          <form action={spotCheckChangesAction}>
            <input type="hidden" name="id" value={l.id} />
            <label className="mb-2 block text-sm font-medium">Or take it off search and ask the host for changes
              <textarea name="note" rows={3} maxLength={2000} required minLength={5} className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-base" />
            </label>
            <button className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">Take Off Search and Ask for Changes</button>
          </form>
        </section>
      )}

      {auto && !auto.passed && (
        <section className={box} aria-labelledby="why-manual">
          <h2 id="why-manual" className="mb-1 font-semibold">Why This Needs a Person</h2>
          <p className="mb-2 text-sm text-zinc-600">Rooms go live by themselves only when every check passes. This one didn&apos;t, because:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {auto.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </section>
      )}

      {l.status === "submitted" && !isOwn && (
        <form action={reviewListingApplication} className={box}>
          <h2 className="mb-1 font-semibold">Decision</h2>
          <p className="mb-4 text-sm text-zinc-600">The host is emailed your decision and any note.</p>
          <input type="hidden" name="id" value={l.id} />
          <label className="mb-4 block text-sm font-medium">Note to the host (needed to ask for changes or reject)
            <textarea name="note" rows={3} maxLength={2000} className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-base" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button name="decision" value="approve" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Approve</button>
            <button name="decision" value="request_changes" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Ask for Changes</button>
            <button name="decision" value="reject" className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">Don&apos;t Approve</button>
          </div>
        </form>
      )}
      <AssignBox kind="listing" refId={String(l.id)} me={me} title={`Room: ${l.title}`} />
    </div>
  );
}
