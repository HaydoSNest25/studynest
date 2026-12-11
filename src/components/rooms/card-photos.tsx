"use client";
// Quick look at the first 3 photos on a search card. Arrows (and swipes) step
// through them; pressing "next" on the last one opens the room, where the full
// gallery is (Hayden, 11 Dec 2026).
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/app/icons";

export function CardPhotos({ ids, href, title, total }: { ids: number[]; href: string; title: string; total: number }) {
  const [i, setI] = useState(0);
  const router = useRouter();
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);
  const next = () => (i < ids.length - 1 ? setI(i + 1) : router.push(href));
  const prev = () => setI(Math.max(0, i - 1));
  const btn = "absolute top-1/2 z-[3] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-zinc-900 shadow-md opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";
  return (
    // Sits above the card's link so swipes work; a plain tap still opens the room.
    // Keyboard users reach the room through the card's title link.
    <div
      className="relative z-[1] h-full w-full cursor-pointer touch-pan-y"
      onPointerDown={(e) => {
        swiped.current = false;
        startX.current = e.pointerType === "mouse" ? null : e.clientX;
      }}
      onPointerUp={(e) => {
        if (startX.current === null) return;
        const dx = e.clientX - startX.current;
        startX.current = null;
        if (Math.abs(dx) > 40) swiped.current = true;
        if (dx < -40) next();
        else if (dx > 40) prev();
      }}
      onClick={(e) => {
        if (swiped.current || (e.target as HTMLElement).closest("button")) return;
        router.push(href);
      }}
    >
      <div className="flex h-full transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `translateX(-${i * 100}%)` }}>
        {ids.map((id, n) => (
          // Plain img: private photo served by our own checked route (live rooms only).
          // eslint-disable-next-line @next/next/no-img-element
          <img key={id} src={`/api/listing-photos/${id}`} alt={n === i ? `Photo ${n + 1} of ${total}` : ""} aria-hidden={n !== i} className="h-full w-full shrink-0 object-cover" loading="lazy" draggable={false} />
        ))}
      </div>
      {ids.length > 1 && (
        <>
          {i > 0 && (
            <button type="button" onClick={prev} className={`${btn} left-2`} aria-label={`Previous photo of ${title}`}>
              <Icon name="chevronLeft" className="size-4" />
            </button>
          )}
          <button type="button" onClick={next} className={`${btn} right-2`} aria-label={i < ids.length - 1 ? `Next photo of ${title}` : `See all photos of ${title}`}>
            <Icon name="chevron" className="size-4" />
          </button>
          <div className="absolute inset-x-0 top-2 z-[3] flex justify-center gap-1" aria-hidden>
            {ids.map((id, n) => <span key={id} className={`size-1.5 rounded-full ${n === i ? "bg-white" : "bg-white/50"}`} />)}
          </div>
        </>
      )}
    </div>
  );
}
