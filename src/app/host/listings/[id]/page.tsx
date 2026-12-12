import { roomLimitFor } from "@/modules/listings/listings";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { feeOn } from "@/modules/host-earnings/calculator";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import {
  getHostListing,
  HOST_EDITABLE,
  missingAnswers,
  reconfirmDueDate,
  reconfirmState,
} from "@/modules/listings/listings";
import { Icon } from "@/components/app/icons";
import { yesNoValue } from "@/components/fields";
import { LISTING_STATUS } from "../../labels";
import { listPhotos, MAX_PHOTOS } from "@/modules/photos/listing-photos";
import { photoStore } from "@/modules/photos/store";
import { confirmListingDetails, copyListing, coverListingPhoto, deleteListingPhoto, pauseListing, removeListing, sendListing } from "../actions";
import { ListingForm } from "./listing-form";
import { AreaMap } from "@/components/maps/area-map";
import { approximateArea } from "@/modules/maps/maps";
import { mapsBrowserKey } from "@/modules/maps/server";
import { PhotoUploader } from "./photo-uploader";
import { aud } from "@/components/rooms/labels";
import { FEATURE_WEEKS, featuredUntil, featuredWeekPrice } from "@/modules/featured/featured";
import { isListingLive } from "@/modules/search/search";
import { featureRoomAction } from "../feature-actions";

export default function ListingPage(props: PageProps<"/host/listings/[id]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-64 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <Content {...props} />
    </Suspense>
  );
}

const box = "mb-6 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:p-6";
const quiet = "rounded-full px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";
const day = (d: Date) => new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", dateStyle: "long" }).format(d);
const PILL = {
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-800 ring-red-200",
  grey: "bg-zinc-100 text-zinc-700 ring-zinc-200",
} as const;

async function Content({ params, searchParams }: PageProps<"/host/listings/[id]">) {
  const me = await requireUser({ roles: ["host"] });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const db = getDb();
  const l = await getHostListing(db, me.id, id);
  if (!l || l.status === "archived") notFound();
  const query = await searchParams;
  const status = LISTING_STATUS[l.status];
  const editable = HOST_EDITABLE.includes(l.status);
  const photos = await listPhotos(db, l.id);
  const photosReady = photoStore() !== null;
  const missing = missingAnswers(l, photos.length);
  const canSend = (l.status === "draft" || l.status === "changes_requested") && missing.length === 0;
  const [rates, maxPlaces] = await Promise.all([currentFeeRates(), roomLimitFor(db, me.id)]);
  const check = reconfirmState(l);
  const mapsKey = mapsBrowserKey();
  const live = l.status === "approved" || l.status === "paused";
  const [featurePrice, featureUntil, featureLive] = live
    ? await Promise.all([featuredWeekPrice(db), featuredUntil(db, l.id), isListingLive(db, l.id)])
    : [null, null, false];
  const weeklyFee = l.weeklyPriceCents ? feeOn(l.weeklyPriceCents * l.studentPlaces, rates) : null;

  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  const defaults: Record<string, string | string[]> = {
    accommodationType: str(l.accommodationType),
    title: str(l.title),
    description: str(l.description),
    streetAddress: str(l.streetAddress),
    suburb: str(l.suburb),
    town: str(l.town),
    postcode: str(l.postcode),
    studentPlaces: str(l.studentPlaces),
    weeklyPrice: l.weeklyPriceCents ? (l.weeklyPriceCents / 100).toFixed(l.weeklyPriceCents % 100 ? 2 : 0) : "",
    billsIncluded: str(yesNoValue(l.billsIncluded)),
    otherCharges: str(l.otherCharges),
    furnishing: str(l.furnishing),
    bathroom: str(l.bathroom),
    kitchen: str(l.kitchen),
    laundry: str(yesNoValue(l.laundry)),
    internet: str(yesNoValue(l.internet)),
    parking: str(l.parking),
    availableFrom: str(l.availableFrom),
    availableTo: str(l.availableTo),
    minWeeks: str(l.minWeeks),
    maxWeeks: str(l.maxWeeks),
    petsAllowed: str(yesNoValue(l.petsAllowed)),
    smokingAllowed: str(yesNoValue(l.smokingAllowed)),
    houseRules: str(l.houseRules),
    quietFrom: str(l.quietFrom),
    quietTo: str(l.quietTo),
    guests: str(l.guests),
    curfew: str(l.curfew),
    accessibility: str(l.accessibility),
    accessFeatures: l.accessFeatures ?? [],
    nearby: str(l.nearby),
    straNumber: str(l.straNumber),
  };

  return (
    <>
      <Link href="/host" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        Back to your hosting
      </Link>
      <div className="mt-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{l.title || "New listing"}</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${PILL[status.tone]}`}>
          Status: {status.label}
        </span>
      </div>
      <div className="space-y-3 empty:hidden [&:not(:empty)]:mb-6">
        {typeof query.error === "string" && <Alert>{query.error}</Alert>}
        {query.saved === "1" && <Alert tone="info">Saved.</Alert>}
        {query.saved === "live" && <Alert tone="info">Saved. Your changes are live.</Alert>}
        {query.saved === "reopened" && <Alert tone="info">Saved. Because the listing changed, send it to our team again to be checked.</Alert>}
        {query.sent === "live" && <Alert tone="info">Your room passed every check and is now live. Students can find it in search.</Alert>}
        {query.sent && query.sent !== "live" && <Alert tone="info">Sent to our team. We&apos;ll email you when it&apos;s checked.</Alert>}
        {query.copied && <Alert tone="info">This is a copy of your other listing. Check the details, add photos, then send it for review.</Alert>}
        {query.confirmed && <Alert tone="info">Thanks. Your listing is confirmed for another year.</Alert>}
      </div>

      {check !== "ok" && (
        <div className={`mb-6 rounded-2xl border p-5 ${check === "overdue" ? "border-red-300 bg-red-50 text-red-950" : "border-amber-300 bg-amber-50 text-amber-950"}`}>
          <p className="font-semibold">Yearly check{check === "overdue" ? " overdue" : " due soon"}</p>
          <p className="mb-3 text-sm">
            Please read through this listing and confirm it&apos;s still right
            {reconfirmDueDate(l) ? ` (due ${day(reconfirmDueDate(l)!)})` : ""}. If something has changed, update it below instead.
          </p>
          <form action={confirmListingDetails}>
            <input type="hidden" name="id" value={l.id} />
            <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover">
              Everything Is Still Correct
            </button>
          </form>
        </div>
      )}

      <div className={box}>
        <p>{status.message}</p>
        {l.reviewNote && l.status !== "submitted" && (
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-zinc-50 p-3">
            <strong className="block text-sm text-zinc-500">Note from our team</strong>
            {l.reviewNote}
          </p>
        )}
        {weeklyFee !== null && l.weeklyPriceCents && (
          <p className="mt-3 text-sm text-zinc-600">
            At {formatAud(l.weeklyPriceCents)} a week{l.studentPlaces > 1 ? ` for each of ${l.studentPlaces} places` : ""}, you&apos;d receive about{" "}
            <strong className="text-zinc-900">{formatAud(l.weeklyPriceCents * l.studentPlaces - weeklyFee)}</strong> a week after StudyNest&apos;s
            fee ({rates.managementFeeBps / 100}%, GST included). An estimate, not a promise of income.
          </p>
        )}
        {(l.status === "draft" || l.status === "changes_requested") && (
          <form action={sendListing} className="mt-4">
            <input type="hidden" name="id" value={l.id} />
            <button type="submit" disabled={!canSend} className="rounded-full bg-brand-600 px-6 py-3 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">
              Send for Review
            </button>
            {missing.length > 0 && <p className="mt-2 text-sm text-zinc-600">Still to answer: {missing.join(", ")}.</p>}
          </form>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          {live && (
            <form action={pauseListing}>
              <input type="hidden" name="id" value={l.id} />
              <input type="hidden" name="paused" value={l.status === "approved" ? "true" : "false"} />
              <button type="submit" className={quiet}>
                {l.status === "approved" ? "Pause Listing" : "Resume Listing"}
              </button>
            </form>
          )}
          <form action={copyListing}>
            <input type="hidden" name="id" value={l.id} />
            <button type="submit" className={quiet}>
              Duplicate<span className="sr-only"> this listing</span>
            </button>
          </form>
        </div>
        {live && l.confirmedAt && check === "ok" && (
          <p className="mt-3 text-xs text-zinc-500">Last confirmed {day(l.confirmedAt)}. We&apos;ll ask you to check it again in a year.</p>
        )}
      </div>

      {featurePrice && live && (
        <section id="featured" className={`${box} scroll-mt-24 border-amber-200`} aria-labelledby="featured-title">
          <h2 id="featured-title" className="mb-1 flex items-center gap-1.5 text-lg font-semibold"><Icon name="star" className="size-5 text-amber-700" />Feature this room</h2>
          <p className="mb-4 text-sm text-zinc-600">
            Show this room first in student searches it already matches, labelled &ldquo;Featured · paid&rdquo; so students know it&apos;s
            a paid placement. It doesn&apos;t change how well it matches anyone. {aud(featurePrice)} a week, paid once by card.
          </p>
          {featureUntil && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Featured until {day(featureUntil)}. Buying more adds to the end.</p>}
          {typeof query.featureError === "string" && <p role="alert" className="mb-4 text-sm text-red-700">{query.featureError}</p>}
          {query.featured === "cancelled" && <p className="mb-4 text-sm text-zinc-600">No payment was taken.</p>}
          {query.featured === "paid" && <p className="mb-4 rounded-lg bg-brand-50 p-3 text-sm font-medium text-brand-800">Paid with your saved card. Your room is featured now. The receipt is in Payments.</p>}
          {featureLive ? (
            <form action={featureRoomAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="listingId" value={l.id} />
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-1 text-sm font-medium">How long?</legend>
                {FEATURE_WEEKS.map((w, i) => (
                  <label key={w} className="flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm ring-1 ring-zinc-300 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-600">
                    <input type="radio" name="weeks" value={w} defaultChecked={i === 0} className="accent-brand-600" />
                    {w} week{w === 1 ? "" : "s"} · {aud(featurePrice * w)}
                  </label>
                ))}
              </fieldset>
              <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover">Pay and Feature</button>
            </form>
          ) : (
            <p className="text-sm text-zinc-600">Only rooms that are live in search can be featured.</p>
          )}
        </section>
      )}

      <section id="photos" className={box}>
        <h2 className="mb-1 text-lg font-semibold">Photos</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Add at least one; 4 to 8 bright photos of the room, bathroom, kitchen and outside work best. Location data hidden
          in phone photos is removed. The first photo is the cover.
        </p>
        {photos.length > 0 && (
          <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p, i) => (
              <li key={p.id} className="overflow-hidden rounded-lg border border-zinc-200">
                {/* Plain img: photos are private and served by our own checked route. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/listing-photos/${p.id}`} alt={`Photo ${i + 1} of this listing`} width={p.width} height={p.height} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                {editable && (
                  <div className="flex items-center justify-between gap-2 p-2 text-sm">
                    {i === 0 ? (
                      <span className="font-medium text-brand-700">Cover photo</span>
                    ) : (
                      <form action={coverListingPhoto}>
                        <input type="hidden" name="id" value={l.id} />
                        <input type="hidden" name="photoId" value={p.id} />
                        <button type="submit" className="text-brand-700 underline">Make Cover<span className="sr-only"> (photo {i + 1})</span></button>
                      </form>
                    )}
                    <form action={deleteListingPhoto}>
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="photoId" value={p.id} />
                      <button type="submit" className="text-red-700 underline">Delete<span className="sr-only"> photo {i + 1}</span></button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && photosReady && <PhotoUploader listingId={l.id} remaining={MAX_PHOTOS - photos.length} />}
        {editable && !photosReady && <p className="text-sm text-amber-800">Photo uploads aren&apos;t switched on yet. Please check back soon.</p>}
        {(l.status === "approved" || l.status === "paused") && photos.length > 0 && (
          <p className="mt-2 text-sm text-zinc-500">Changing photos sends the listing back to our team to check.</p>
        )}
      </section>

      {mapsKey && (
        <section id="location" className={box}>
          <h2 className="mb-1 text-lg font-semibold">Location</h2>
          {l.latitude != null && l.longitude != null ? (
            <>
              <p className="mb-3 text-sm text-zinc-600">
                Students will see roughly this area, never your street address. We share the address only once a stay
                is agreed.
              </p>
              <AreaMap area={approximateArea({ lat: l.latitude, lng: l.longitude })} label="Map of the area students will see" />
            </>
          ) : (
            <p className="text-sm text-zinc-600">
              {l.geocodedAddress
                ? "We couldn't find this address on the map. Check the street address and suburb, then save again."
                : "Add the street address and suburb, then save, to see the area students will see."}
            </p>
          )}
        </section>
      )}

      {editable ? (
        <div className={box}>
          {(l.status === "approved" || l.status === "paused") && (
            <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              Price, dates and features update straight away. Changes to the type of place, title, description,
              address, number of places, bathroom, kitchen, other charges or house rules go back to our team to
              check before students see them.
            </p>
          )}
          <ListingForm id={l.id} defaults={defaults} maxPlaces={maxPlaces} />
        </div>
      ) : null}

      <details className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-medium text-red-700">Remove this listing</summary>
        <form action={removeListing} className="mt-3">
          <input type="hidden" name="id" value={l.id} />
          <p className="mb-3 text-sm text-zinc-600">Students won&apos;t see it, and it frees up its student places. This can&apos;t be undone from here.</p>
          <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">
            Yes, Remove It
          </button>
        </form>
      </details>
    </>
  );
}
