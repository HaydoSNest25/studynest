"use client";
// Google Maps may set its own cookies, so maps load only after the person says yes
// (D-042). The choice is kept in this browser and can be changed at /cookies.
// StudyNest's own cookies are only the essential sign-in ones.
import { useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/app/icons";

export const MAPS_KEY = "studynest-maps";
const EVENT = "studynest-maps-change";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const read = () => {
  try {
    return localStorage.getItem(MAPS_KEY);
  } catch {
    return null;
  }
};

export function setMapsChoice(value: "allowed" | null) {
  try {
    if (value) localStorage.setItem(MAPS_KEY, value);
    else localStorage.removeItem(MAPS_KEY);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useMapsAllowed() {
  return useSyncExternalStore(subscribe, () => read() === "allowed", () => false);
}

export function MapConsent({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const allowed = useMapsAllowed();
  if (allowed) return <>{children}</>;
  return (
    <div className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-6 text-center ${compact ? "h-64 sm:h-72" : "min-h-80 py-10"}`}>
      <Icon name="map" className="size-8 text-zinc-500" />
      <p className="mt-3 font-semibold text-zinc-900">Show the map?</p>
      <p className="mt-1 max-w-md text-sm text-zinc-600">
        Maps come from Google, which may set its own cookies. We only show an approximate area, never the address.{" "}
        <a href="/cookies" className="font-medium text-brand-700 underline">About cookies</a>
      </p>
      <button
        type="button"
        onClick={() => setMapsChoice("allowed")}
        className="mt-4 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
      >
        Show Maps
      </button>
    </div>
  );
}
