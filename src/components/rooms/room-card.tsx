import Link from "next/link";
import { Icon } from "@/components/app/icons";
import type { SearchResult } from "@/modules/search/search";
import { aud, STAY_TYPE } from "./labels";
import { toggleSavedRoom } from "./save-actions";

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

export function RoomCard({ r, canSave, back }: { r: SearchResult; canSave: boolean; back: string }) {
  const l = r.listing;
  const title = l.title ?? "Room";
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-sm">
      <div className="relative aspect-[4/3] bg-zinc-100">
        {r.coverPhotoId ? (
          // Plain img: private photo served by our own checked route (live rooms only).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/listing-photos/${r.coverPhotoId}`} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-zinc-400"><Icon name="bed" className="size-10" /></div>
        )}
        {r.match && (
          <span className="absolute left-3 top-3 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-semibold text-brand-800 shadow-sm">
            {r.match.score}% match
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold text-zinc-900">
          <Link href={`/rooms/${l.id}`} className="hover:underline">{title}</Link>
        </h3>
        <p className="mt-0.5 text-sm text-zinc-600">
          {[l.suburb, l.town].filter(Boolean).join(", ")}
          {l.accommodationType ? ` · ${STAY_TYPE[l.accommodationType]}` : ""}
        </p>
        <p className="mt-2 text-lg font-bold text-zinc-900">
          {l.weeklyPriceCents ? aud(l.weeklyPriceCents) : "Price on request"}
          <span className="text-sm font-normal text-zinc-600"> a week{l.billsIncluded ? ", bills included" : ""}</span>
        </p>
        {r.distanceKm !== null && <p className="text-sm text-zinc-600">About {r.distanceKm} km from campus (straight line)</p>}
        {r.match && r.match.good.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-sm text-brand-800">
            {r.match.good.slice(0, 2).map((g) => (
              <li key={g} className="flex gap-1.5"><Icon name="check" className="mt-0.5 size-4 shrink-0" />{g}</li>
            ))}
          </ul>
        )}
        {r.match && r.match.check.length > 0 && <p className="mt-1 text-sm text-amber-800">To check: {r.match.check[0]}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <Link href={`/rooms/${l.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
            View room<span className="sr-only">: {title}</span>
          </Link>
          {canSave && <SaveButton listingId={l.id} saved={r.saved} back={back} title={title} />}
        </div>
      </div>
    </li>
  );
}
