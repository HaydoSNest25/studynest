"use client";
// Quick search in the admin top bar. Suggestions appear as you type (account
// numbers, names, emails, booking and receipt numbers, rooms). Press / or Ctrl+K
// to jump here. Enter without picking a suggestion opens the full results page.
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/app/icons";

type Link = { kind: string; href: string; label: string; detail: string };

export function QuickSearch() {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [links, setLinks] = useState<Link[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState("");

  // Keyboard shortcut, ignored while typing in another field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ask for suggestions a moment after typing stops.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/admin/search/suggest?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        if (!res.ok) return;
        const body = (await res.json()) as { links: Link[] };
        setLinks(body.links);
        setActive(-1);
        setOpen(true);
        setStatus(body.links.length ? `${body.links.length} suggestion${body.links.length === 1 ? "" : "s"}` : "No matches");
      } catch {
        // Aborted or offline: the Enter key still opens the full results page.
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  const showList = open && q.trim().length >= 2;

  return (
    <form
      role="search"
      action="/admin/search"
      className="relative w-full max-w-md"
      onSubmit={(e) => {
        if (showList && active >= 0 && links[active]) {
          e.preventDefault();
          go(links[active].href);
        }
      }}
    >
      <label htmlFor={`${id}-q`} className="sr-only">
        Search accounts, bookings, receipts and rooms
      </label>
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-zinc-400" />
      <input
        ref={input}
        id={`${id}-q`}
        name="q"
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        placeholder="Search AC-number, name, email, SN-BK…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value.trim().length < 2) setOpen(false);
        }}
        onFocus={() => links.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && links.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % links.length);
          } else if (e.key === "ArrowUp" && links.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? links.length - 1 : a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 pr-12 pl-10 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-brand-500 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-200"
      />
      <kbd aria-hidden className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-zinc-200 bg-surface px-1.5 font-sans text-[11px] text-zinc-500 sm:block">
        /
      </kbd>
      <p aria-live="polite" className="sr-only">
        {showList ? status : ""}
      </p>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Suggestions"
        hidden={!showList}
        className="animate-rise absolute inset-x-0 top-full z-40 mt-2 max-h-[70vh] overflow-auto rounded-xl border border-zinc-200 bg-surface p-1.5 shadow-xl"
      >
        {links.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No matches. Press Enter to search everything.</li>}
        {links.map((l, i) => (
          <li
            key={`${l.kind}-${l.href}`}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault();
              go(l.href);
            }}
            onMouseEnter={() => setActive(i)}
            className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-brand-50" : ""}`}
          >
            <span className="w-16 shrink-0 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">{l.kind}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-zinc-900">{l.label}</span>
              <span className="block truncate text-xs text-zinc-500">{l.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </form>
  );
}
