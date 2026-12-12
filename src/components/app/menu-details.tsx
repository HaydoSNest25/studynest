"use client";
// A <details> drop-down that behaves like a proper menu (Hayden, 12 Dec): it closes when
// you click or tap anywhere else, press Escape, pick a link, or go back or forward.
// (No usePathname here: it would force the whole site header out of static rendering.)
import { useEffect, useRef, type ReactNode } from "react";

export function MenuDetails({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        el.open = false;
        el.querySelector("summary")?.focus();
        return;
      }
      if (!el.contains(e.target as Node)) el.open = false;
    };
    const shut = () => ref.current && (ref.current.open = false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("popstate", shut);
    return () => {
      window.removeEventListener("popstate", shut);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details
      ref={ref}
      className={className}
      // A link inside was chosen: close straight away, even if it's the page you're on.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false;
      }}
    >
      {children}
    </details>
  );
}
