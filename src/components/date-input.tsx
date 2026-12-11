"use client";
// A date field that matches the site: a normal date input (so typing, required, min and
// max all still work without JavaScript) plus our own calendar popover in brand styles,
// replacing the browser's grey picker.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./app/icons";

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string | undefined | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : null);

/** The 6 x 7 grid of days shown for a month, starting on Monday. Exported for tests. */
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i));
}

type Props = Omit<ComponentProps<"input">, "type" | "defaultValue"> & { defaultValue?: string; className?: string };

export function DateInput({ className = "", defaultValue, min, max, ...rest }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // The calendar floats above everything (portal + fixed position), so cards with
  // hidden overflow, sticky headers or tables never clip it. It opens below the
  // field, or above when there isn't room, and stays inside the screen.
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const popId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValue ?? "");
  const selected = parse(value);
  const [view, setView] = useState(() => selected ?? parse(typeof min === "string" ? min : null) ?? new Date());
  const [focus, setFocus] = useState<string>(value || iso(new Date()));
  const today = iso(new Date());
  const minS = typeof min === "string" ? min : undefined;
  const maxS = typeof max === "string" ? max : undefined;
  const allowed = (s: string) => (!minS || s >= minS) && (!maxS || s <= maxS);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { const t = e.target as Node; if (!box.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    document.addEventListener("mousedown", away);
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus();
    return () => document.removeEventListener("mousedown", away);
  }, [open, focus]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      const h = pop.current?.offsetHeight ?? 380;
      const w = pop.current?.offsetWidth ?? 288;
      if (!r) return;
      const below = window.innerHeight - r.bottom;
      const top = below >= h + 12 || r.top < h + 12 ? r.bottom + 8 : r.top - h - 8;
      const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      setPos({ top: Math.max(8, top), left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  function choose(s: string) {
    const el = input.current!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, s);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    setValue(s);
    setOpen(false);
    el.focus();
  }

  function move(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (e.key === "Escape") { setOpen(false); input.current?.focus(); return; }
    if (step === undefined) return;
    e.preventDefault();
    const d = parse(focus)!;
    d.setDate(d.getDate() + step);
    setFocus(iso(d));
    if (d.getMonth() !== view.getMonth()) setView(new Date(d.getFullYear(), d.getMonth(), 1));
  }

  function shift(months: number) {
    const v = new Date(view.getFullYear(), view.getMonth() + months, 1);
    setView(v);
    setFocus(iso(v));
  }

  const label = view.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  return (
    <div ref={box} className="relative">
      <input
        ref={input}
        type="date"
        defaultValue={defaultValue}
        min={min}
        max={max}
        onChange={(e) => setValue(e.target.value)}
        className={`${className} pr-10 [&::-webkit-calendar-picker-indicator]:hidden`}
        {...rest}
      />
      <button
        type="button"
        aria-label="Choose a date"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popId}
        onClick={() => { const s = parse(value) ?? view; setView(new Date(s.getFullYear(), s.getMonth(), 1)); setFocus(value || iso(s)); setOpen((o) => !o); }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-zinc-600 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        <Icon name="calendar" className="size-5" />
      </button>
      {open && createPortal(
        <div
          ref={pop}
          id={popId}
          role="dialog"
          aria-label="Choose a date"
          style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          className="z-[70] w-72 rounded-2xl border border-zinc-200 bg-surface p-3 shadow-2xl animate-[pop-in_120ms_ease-out] motion-reduce:animate-none"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="rounded-full p-2 text-zinc-700 hover:bg-zinc-100"><Icon name="chevron" className="size-4 rotate-180" /></button>
            <p className="font-semibold" aria-live="polite">{label}</p>
            <button type="button" onClick={() => shift(1)} aria-label="Next month" className="rounded-full p-2 text-zinc-700 hover:bg-zinc-100"><Icon name="chevron" className="size-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs font-semibold text-zinc-600" aria-hidden>
            {DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
          </div>
          <div ref={grid} role="grid" aria-label={label} className="grid grid-cols-7 gap-0.5" onKeyDown={move}>
            {monthGrid(view.getFullYear(), view.getMonth()).map((d) => {
              const s = iso(d);
              const inMonth = d.getMonth() === view.getMonth();
              const ok = allowed(s);
              const isSel = s === value;
              return (
                <button
                  key={s}
                  type="button"
                  role="gridcell"
                  data-day={s}
                  tabIndex={s === focus ? 0 : -1}
                  disabled={!ok}
                  aria-selected={isSel}
                  aria-label={d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  onClick={() => choose(s)}
                  className={`aspect-square rounded-full text-sm transition ${
                    isSel ? "bg-brand-600 font-semibold text-white" :
                    !ok ? "cursor-not-allowed text-zinc-300 line-through" :
                    s === today ? "font-semibold text-brand-700 ring-1 ring-brand-600 hover:bg-brand-50" :
                    inMonth ? "text-zinc-800 hover:bg-brand-50" : "text-zinc-500 hover:bg-zinc-100"
                  } focus-visible:outline-2 focus-visible:outline-brand-600`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-zinc-200 pt-2 text-sm">
            <button type="button" onClick={() => choose("")} className="rounded-full px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-100">Clear</button>
            {allowed(today) && <button type="button" onClick={() => choose(today)} className="rounded-full px-3 py-1.5 font-semibold text-brand-700 hover:bg-brand-50">Today</button>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
