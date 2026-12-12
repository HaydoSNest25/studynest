"use client";
// Tells StudyNest's own analytics (D-066) which page was opened. No cookies, nothing
// stored in the browser, and nothing sent when the browser asks not to be tracked.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export function AnalyticsBeacon() {
  const path = usePathname();
  const params = useSearchParams();
  const first = useRef(true);
  const source = params.get("utm_source") ?? params.get("ref");

  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl || nav.doNotTrack === "1") return;
    const referrer = first.current ? document.referrer : null;
    first.current = false;
    const payload = JSON.stringify({ path, referrer, source, lang: document.documentElement.lang || null });
    const blob = new Blob([payload], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/a", blob)) {
      void fetch("/api/a", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  }, [path, source]);

  return null;
}
