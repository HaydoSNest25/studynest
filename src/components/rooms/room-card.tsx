import Link from "next/link";
import { Icon } from "@/components/app/icons";
import type { SearchResult } from "@/modules/search/search";
import { stateFromPostcode } from "@/lib/au-states";
import { aud, BATHROOM, FURNISHING, PARKING, STAY_TYPE } from "./labels";
import { toggleSavedRoom } from "./save-actions";
import { CardPhotos } from "./card-photos";
import { BAND_LABEL } from "@/modules/pricing/price-check";
import { HOUSEHOLD_LABEL } from "@/modules/accounts/gender-rules";

export function SaveButton({ listingId, saved, back, title }: { listingId: number; saved: boolean; back: string; title: string }) {
  return (
    <form action={toggleSavedRoom}>
      <input type="hidden" name="listingId" value={listingId} />
      <input type="hidden" name="save" value={saved ? "0" : "1"} />
      <input type="hidden" name="back" value={back} />
      <button
        type="submit"
        aria-pressed={saved}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${saved ? "bg-brand-50 text-brand-800 ring-brand-200" : "bg-surface text-zinc-700 ring-zinc-300 hover:bg-zinc-50"}`}
      >
        <Icon name="heart" className={`size-4 ${saved ? "fill-current" : ""}`} />
        {saved ? "Saved" : "Save"}
        <span className="sr-only"> {title}</span>
      </button>
    </form>
  );
}

/** A room in search results. The whole card opens the room; Save sits above the link. */
export function RoomCard({ r, canSave, back, featuredUntil }: { r: SearchResult; canSave: boolean; back: string; featuredUntil?: Date }) {
  const l = r.listing;
  const title = l.title ?? "Room";
  const state = stateFromPostcode(l.postcode);
  const place = [l.suburb, l.town].filter(Boolean).join(", ") + (state ? ` ${state}` : "");
  const facts = [
    l.furnishing ? FURNISHING[l.furnishing] : null,
    l.bathroom ? BATHROOM[l.bathroom] : null,
    l.parking && l.parking !== "none" ? PARKING[l.parking] : null,
  ].filter((f): f is NonNullable<typeof f> => !!f);
  return (
    <li className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none ${featuredUntil ? "border-amber-300 ring-1 ring-amber-200" : "border-zinc-200"}`}>
      <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
        {r.previewPhotoIds.length > 0 ? (
          <CardPhotos ids={r.previewPhotoIds} href={`/rooms/${l.id}`} title={title} total={r.photoCount} />
        ) : (
          <div className="flex h-full items-center justify-center text-zinc-400"><Icon name="bed" className="size-10" /></div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-20 bg-gradient-to-t from-black/55 to-transparent" aria-hidden />
        <p className="pointer-events-none absolute bottom-3 left-3 z-[2] text-white drop-shadow">
          <span className="text-xl font-bold">{l.weeklyPriceCents ? aud(l.weeklyPriceCents) : "Price on request"}</span>
          {l.weeklyPriceCents ? <span className="text-sm font-medium"> a week</span> : null}
        </p>
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
          {featuredUntil && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 shadow-sm">
              <Icon name="star" className="size-3.5" />Featured<span className="font-medium"> · paid</span>
            </span>
          )}
          {r.match && (
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-brand-800 shadow-sm">{r.match.score}% match</span>
          )}
        </div>
        {r.photoCount > 1 && (
          <span className="pointer-events-none absolute bottom-3 right-3 z-[2] rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white">{r.photoCount} photos</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold leading-snug text-zinc-900">
          <Link href={`/rooms/${l.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline">
            {title}
          </Link>
        </h3>
        <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-600"><Icon name="pin" className="size-4 shrink-0" />{place}</p>
        <p className="mt-2 text-sm text-zinc-700">
          {l.accommodationType ? STAY_TYPE[l.accommodationType] : "Room"}
          {l.billsIncluded ? " · Bills included" : ""}
        </p>
        {facts.length > 0 && <p className="mt-1 text-sm text-zinc-600">{facts.join(" · ")}</p>}
        {r.household !== "anyone" && <p className="mt-1 text-sm font-medium text-zinc-700"><Icon name="users" className="mr-1 inline size-4 align-[-3px]" />{HOUSEHOLD_LABEL[r.household]}</p>}
        {r.distanceKm !== null && <p className="mt-1 text-sm text-zinc-600">About {r.distanceKm} km from campus (straight line)</p>}
        {r.priceBand && (
          <p className={`mt-2 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${r.priceBand === "good" ? "bg-emerald-50 text-emerald-900 ring-emerald-200" : r.priceBand === "fair" ? "bg-brand-50 text-brand-900 ring-brand-200" : "bg-amber-50 text-amber-900 ring-amber-200"}`}>
            <Icon name="chart" className="size-3.5" />{BAND_LABEL[r.priceBand]}<span className="sr-only"> compared with similar rooms</span>
          </p>
        )}
        {r.match && r.match.good.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-sm text-brand-800">
            {r.match.good.slice(0, 2).map((g) => (
              <li key={g} className="flex gap-1.5"><Icon name="check" className="mt-0.5 size-4 shrink-0" />{g}</li>
            ))}
          </ul>
        )}
        {r.match && r.match.check.length > 0 && <p className="mt-1 text-sm text-amber-800">To check: {r.match.check[0]}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800">
            <Icon name="shield" className="size-4" />Police-checked home
          </span>
          {canSave && (
            <div className="relative z-10">
              <SaveButton listingId={l.id} saved={r.saved} back={back} title={title} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
