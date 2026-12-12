"use client";
// Room photos: a grid that opens a full-screen viewer. In the viewer people can
// step through photos (arrows, keys, swipe), zoom (buttons, +/-, wheel, pinch,
// double-click) and drag to look around a zoomed photo.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/app/icons";

type Photo = { id: number; width: number | null; height: number | null };
const MAX = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function PhotoGallery({ photos }: { photos: Photo[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const show = (i: number) => {
    setOpen(i);
    dialog.current?.showModal();
  };
  return (
    <>
      <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Photos">
        {photos.map((p, i) => (
          <li key={p.id} className={i === 0 ? "sm:col-span-2 sm:row-span-2" : ""}>
            <button type="button" onClick={() => show(i)} className="group relative block h-full w-full overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600" aria-label={`Open photo ${i + 1} of ${photos.length}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/listing-photos/${p.id}`} alt="" width={p.width ?? undefined} height={p.height ?? undefined} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] motion-reduce:transform-none" loading={i < 3 ? "eager" : "lazy"} />
              {i === 0 && photos.length > 1 && (
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-sm font-semibold text-zinc-900 shadow">
                  <Icon name="expand" className="size-4" />All {photos.length} photos
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        onClose={() => setOpen(null)}
        aria-label="Photo viewer"
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-zinc-950 p-0 text-white backdrop:bg-black/90"
      >
        {open !== null && <Viewer photos={photos} start={open} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function Viewer({ photos, start, onClose }: { photos: Photo[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const swipeX = useRef<number | null>(null);

  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const go = useCallback(
    (d: number) => {
      setI((n) => (n + d + photos.length) % photos.length);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    [photos.length],
  );
  const zoomTo = useCallback((z: number) => {
    const next = clamp(z, 1, MAX);
    setZoom(next);
    if (next === 1) setPan({ x: 0, y: 0 });
    else setPan((p) => limit(p, next, stage.current));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") zoomTo(zoom + 0.5);
      else if (e.key === "-") zoomTo(zoom - 0.5);
      else if (e.key === "0") zoomTo(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, zoom, zoomTo]);

  const p = photos[i]!;
  const tool = "grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40";
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 p-3">
        <p className="text-sm font-medium" aria-live="polite">Photo {i + 1} of {photos.length}{zoom > 1 ? ` · ${Math.round(zoom * 100)}%` : ""}</p>
        <div className="flex gap-2">
          <button type="button" className={tool} onClick={() => zoomTo(zoom - 0.5)} disabled={zoom <= 1} aria-label="Zoom out"><Icon name="zoomOut" /></button>
          <button type="button" className={tool} onClick={() => zoomTo(zoom + 0.5)} disabled={zoom >= MAX} aria-label="Zoom in"><Icon name="zoomIn" /></button>
          <button type="button" className={tool} onClick={onClose} aria-label="Close photos" autoFocus><Icon name="close" /></button>
        </div>
      </div>
      {/* The arrows sit beside the photo area, not inside it: the photo area captures the
          pointer for dragging, which used to swallow clicks on the arrows (Hayden, 12 Dec). */}
      <div className="relative flex-1">
      <div
        ref={stage}
        className={`absolute inset-0 touch-none select-none overflow-hidden ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
        onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))}
        onDoubleClick={() => (zoom > 1 ? reset() : zoomTo(2))}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom };
          } else swipeX.current = e.clientX;
        }}
        onPointerMove={(e) => {
          const last = pointers.current.get(e.pointerId);
          if (!last) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            zoomTo((pinch.current.zoom * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pinch.current.dist);
          } else if (zoom > 1) {
            setPan((p) => limit({ x: p.x + e.clientX - last.x, y: p.y + e.clientY - last.y }, zoom, stage.current));
          }
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinch.current = null;
          if (zoom === 1 && swipeX.current !== null && pointers.current.size === 0) {
            const dx = e.clientX - swipeX.current;
            if (dx < -50) go(1);
            else if (dx > 50) go(-1);
          }
          swipeX.current = null;
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          pinch.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={p.id}
          src={`/api/listing-photos/${p.id}`}
          alt={`Photo ${i + 1} of ${photos.length}`}
          draggable={false}
          className="absolute inset-0 m-auto max-h-full max-w-full object-contain transition-transform duration-100 motion-reduce:transition-none"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        />
      </div>
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} className={`${tool} absolute left-3 top-1/2 z-10 -translate-y-1/2`} aria-label="Previous photo"><Icon name="chevronLeft" /></button>
            <button type="button" onClick={() => go(1)} className={`${tool} absolute right-3 top-1/2 z-10 -translate-y-1/2`} aria-label="Next photo"><Icon name="chevron" /></button>
          </>
        )}
      </div>
      <p className="p-3 text-center text-xs text-zinc-300">Scroll, pinch or double-click to zoom. Drag to look around. Arrow keys change photo.</p>
    </div>
  );
}

/** Keep a zoomed photo from being dragged off screen. */
function limit(p: { x: number; y: number }, zoom: number, el: HTMLElement | null) {
  if (!el) return p;
  const maxX = (el.clientWidth * (zoom - 1)) / 2;
  const maxY = (el.clientHeight * (zoom - 1)) / 2;
  return { x: clamp(p.x, -maxX, maxX), y: clamp(p.y, -maxY, maxY) };
}
