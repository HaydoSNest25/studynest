"use client";
// Once a search is set up, the big search bar folds into one compact line that says
// what you searched for, with "Edit search" to open it again (Hayden, 11 Dec 2026).
// The fields stay in the form while folded, so quick filters and sorting keep them.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/app/icons";

export function CollapsibleSearch({ summary, startFolded, children }: { summary: string; startFolded: boolean; children: ReactNode }) {
  const [folded, setFolded] = useState(startFolded);
  return (
    <>
      {folded && (
        <div className="flex items-center gap-3 rounded-full border border-zinc-200 bg-surface py-2 pl-5 pr-2 shadow-md">
          <Icon name="search" className="size-5 shrink-0 text-brand-700" />
          <p className="min-w-0 flex-1 truncate font-medium text-zinc-900" title={summary}>{summary}</p>
          <button type="button" onClick={() => setFolded(false)} aria-expanded={false} aria-controls="search-bar" className="shrink-0 rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">
            Edit search
          </button>
        </div>
      )}
      <div id="search-bar" hidden={folded}>
        {children}
        {startFolded && !folded && (
          <button type="button" onClick={() => setFolded(true)} className="mt-2 text-sm font-semibold text-brand-700 hover:underline">Fold search away</button>
        )}
      </div>
    </>
  );
}
