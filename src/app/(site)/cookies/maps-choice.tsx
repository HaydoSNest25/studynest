"use client";
import { setMapsChoice, useMapsAllowed } from "@/components/maps/map-consent";

export function MapsChoice() {
  const allowed = useMapsAllowed();
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
      <p className="text-zinc-700">Google Maps: <strong>{allowed ? "allowed" : "not allowed"}</strong></p>
      <button
        type="button"
        onClick={() => setMapsChoice(allowed ? null : "allowed")}
        className="rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
      >
        {allowed ? "Stop showing maps" : "Allow maps"}
      </button>
    </div>
  );
}
