import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { feeOn } from "@/modules/host-earnings/calculator";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { getHostListing, getPlatformSetting, HOST_EDITABLE, missingAnswers } from "@/modules/listings/listings";
import { yesNoValue } from "../../fields";
import { LISTING_STATUS } from "../../labels";
import { listPhotos, MAX_PHOTOS } from "@/modules/photos/listing-photos";
import { photoStore } from "@/modules/photos/store";
import { coverListingPhoto, deleteListingPhoto, pauseListing, removeListing, sendListing } from "../actions";
import { ListingForm } from "./listing-form";
import { PhotoUploader } from "./photo-uploader";

export default function ListingPage(props: PageProps<"/host/listings/[id]">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}

const box = "mb-6 rounded-xl border border-zinc-200 bg-white p-6";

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
  const [rates, maxPlaces] = await Promise.all([currentFeeRates(), getPlatformSetting(db, "max_student_rooms_per_host")]);
  const weeklyFee = l.weeklyPriceCents ? feeOn(l.weeklyPriceCents * l.studentPlaces, rates) : null;

  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  const defaults: Record<string, string> = {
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
    accessibility: str(l.accessibility),
    nearby: str(l.nearby),
  };

  return (
    <>
      <Link href="/host" className="text-sm text-brand-700 underline">Back to your hosting</Link>
      <h1 className="mt-4 mb-2 font-display text-3xl font-bold tracking-tight">{l.title || "New listing"}</h1>
      <p className="mb-6 text-zinc-600">Status: <strong className="text-zinc-900">{status.label}</strong></p>
      {typeof query.error === "string" && <Alert>{query.error}</Alert>}
      {query.saved === "1" && <Alert tone="info">Saved.</Alert>}
      {query.saved === "reopened" && <Alert tone="info">Saved. Because the listing changed, send it to our team again to be checked.</Alert>}
      {query.sent && <Alert tone="info">Sent to our team. We&apos;ll email you when it&apos;s checked.</Alert>}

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
            <button type="submit" disabled={!canSend} className="rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50">
              Send for review
            </button>
            {missing.length > 0 && <p className="mt-2 text-sm text-zinc-600">Still to answer: {missing.join(", ")}.</p>}
          </form>
        )}
        {(l.status === "approved" || l.status === "paused") && (
          <form action={pauseListing} className="mt-4">
            <input type="hidden" name="id" value={l.id} />
            <input type="hidden" name="paused" value={l.status === "approved" ? "true" : "false"} />
            <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              {l.status === "approved" ? "Pause listing" : "Resume listing"}
            </button>
          </form>
        )}
      </div>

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
                        <button type="submit" className="text-brand-700 underline">Make cover<span className="sr-only"> (photo {i + 1})</span></button>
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

      {editable ? (
        <div className={box}>
          {(l.status === "approved" || l.status === "paused") && (
            <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              Changing an approved listing sends it back to our team to check before students see it.
            </p>
          )}
          <ListingForm id={l.id} defaults={defaults} maxPlaces={maxPlaces} />
        </div>
      ) : null}

      <details className="rounded-xl border border-zinc-200 bg-white p-5">
        <summary className="cursor-pointer text-sm font-medium text-red-700">Remove this listing</summary>
        <form action={removeListing} className="mt-3">
          <input type="hidden" name="id" value={l.id} />
          <p className="mb-3 text-sm text-zinc-600">Students won&apos;t see it, and it frees up its student places. This can&apos;t be undone from here.</p>
          <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">
            Yes, remove it
          </button>
        </form>
      </details>
    </>
  );
}
