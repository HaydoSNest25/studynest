"use client";
// Once a search is set up, the search bar shows what you searched for in the same bar
// shape, read-only (Hayden, 11-12 Dec 2026). Tap any part to edit it: the bar opens with
// that field ready to type in. The fields stay in the form while folded, so quick filters
// and sorting keep them.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/app/icons";

export type SearchPart = { name: string; label: string; value: string; empty: string };

export function CollapsibleSearch({ parts, startFolded, children }: { parts: SearchPart[]; startFolded: boolean; children: ReactNode }) {
  const [folded, setFolded] = useState(startFolded);

  function open(name?: string) {
    setFolded(false);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(`#search-bar [name="${name ?? parts[0]?.name}"]`);
      el?.focus();
      el?.select?.();
    });
  }

  return (
    <>
      {folded && (
        <div className="grid overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-md sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.7fr_0.9fr_auto] lg:rounded-full">
          {parts.map((p, i) => (
            <button
              key={p.name}
              type="button"
              onClick={() => open(p.name)}
              aria-controls="search-bar"
              aria-expanded={false}
              className={`block cursor-text border-zinc-200 px-5 py-3 text-left transition hover:bg-zinc-50 ${i < parts.length - 1 ? "border-b lg:border-b-0 lg:border-r" : "border-b lg:border-b-0"} ${i % 2 === 1 ? "sm:border-l lg:border-l-0" : ""}`}
            >
              <span className="block text-xs font-bold uppercase tracking-wide text-zinc-600">{p.label}</span>
              <span className={`block truncate py-1 text-base ${p.value ? "font-medium text-zinc-900" : "text-zinc-500"}`}>{p.value || p.empty}</span>
              <span className="sr-only"> (edit)</span>
            </button>
          ))}
          <div className="flex items-center p-2 sm:col-span-2 lg:col-span-1">
            <button type="button" onClick={() => open()} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-hover">
              <Icon name="search" className="size-5" />
              Edit Search
            </button>
          </div>
        </div>
      )}
      <div id="search-bar" hidden={folded}>
        {children}
      </div>
    </>
  );
}
