"use client";
// Shown once when every journey step is done: the ticks gather into the middle one, it
// glows green, then the tile closes for good (remembered in this browser).
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "./icons";

const PLAY_MS = 3400;
// Whether this browser had already seen the celebration when the page loaded.
const seenCache = new Map<string, boolean>();
function seenAtLoad(key: string) {
  if (!seenCache.has(key)) {
    let v = false;
    try { v = localStorage.getItem(key) === "1"; } catch {}
    seenCache.set(key, v);
  }
  return seenCache.get(key)!;
}
const noSubscribe = () => () => {};

export function JourneyDone({ id, count, title }: { id: string; count: number; title: string }) {
  const key = `studynest-journey-done-${id}`;
  const seen = useSyncExternalStore(noSubscribe, () => seenAtLoad(key), () => true);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (seen) return;
    try { localStorage.setItem(key, "1"); } catch {}
    const t = setTimeout(() => setDone(true), PLAY_MS);
    return () => clearTimeout(t);
  }, [seen, key]);

  if (seen || done) return null;
  const mid = Math.floor(count / 2);
  return (
    <section
      aria-label="Progress"
      className="mb-6 overflow-hidden rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm motion-safe:[animation:journey-close_0.5s_ease-in_2.9s_forwards]"
    >
      <p role="status" className="sr-only">{title}</p>
      <ol className="relative mx-auto flex max-w-3xl items-center [container-type:inline-size]" aria-hidden>
        {Array.from({ length: count }, (_, i) => {
          const centre = i === mid;
          return (
            <li key={i} className="flex flex-1 justify-center">
              <span
                style={{ ["--gather" as string]: `calc(${mid - i} * 100cqw / ${count})` }}
                className={`relative z-10 flex size-8 items-center justify-center rounded-full text-white ${
                  centre
                    ? "bg-brand-600 motion-safe:[animation:journey-glow_0.3s_ease-out_0.7s_forwards,journey-pulse_0.7s_ease-out_0.9s_2] motion-reduce:bg-green-600"
                    : "bg-brand-600 motion-safe:[animation:journey-gather_0.7s_ease-in-out_forwards]"
                }`}
              >
                <Icon name="check" className="size-4" />
              </span>
            </li>
          );
        })}
        <span className="absolute inset-x-[8%] top-1/2 -z-0 h-0.5 -translate-y-1/2 bg-brand-600 motion-safe:[animation:journey-gather_0.7s_ease-in-out_forwards] [--gather:0]" />
      </ol>
      <p className="mt-4 text-center font-display text-lg font-bold text-green-700">{title}</p>
    </section>
  );
}
