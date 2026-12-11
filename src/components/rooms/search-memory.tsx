"use client";
// Remembers the last room search (filters, sort and page) for this browser tab, so
// opening a room and coming back, or tapping "Find a room" again, keeps everything
// the student set up (Hayden, 11 Dec 2026). Stored in sessionStorage only.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Icon } from "@/components/app/icons";

const KEY = "studynest-last-search";
const read = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

export function RememberSearch() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const q = params.toString();
  useEffect(() => {
    try {
      if (q) sessionStorage.setItem(KEY, q);
      else {
        const saved = sessionStorage.getItem(KEY);
        if (saved) router.replace(`${path}?${saved}`, { scroll: false });
      }
    } catch {
      // Private browsing without storage: nothing to remember.
    }
  }, [q, path, router]);
  return null;
}

const noop = () => () => {};

export function BackToResults() {
  const saved = useSyncExternalStore(noop, read, () => "");
  return (
    <Link href={saved ? `/rooms?${saved}` : "/rooms"} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
      <Icon name="chevron" className="size-4 rotate-180" />
      {saved ? "Back to your search" : "All rooms"}
    </Link>
  );
}
