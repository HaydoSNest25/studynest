"use client";
import { useEffect, useRef } from "react";

/** Counts one view when at least half the ad has been on screen for a second. */
export function ViewBeacon({ id }: { id: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          timer = setTimeout(() => {
            io.disconnect();
            const url = `/api/ads/${id}/view`;
            if (!navigator.sendBeacon?.(url)) void fetch(url, { method: "POST", keepalive: true });
          }, 1000);
        } else if (timer) clearTimeout(timer);
      },
      { threshold: 0.5 },
    );
    io.observe(box);
    return () => {
      io.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [id]);
  return <span ref={ref} hidden />;
}
