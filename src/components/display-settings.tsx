"use client";
// Text size and contrast (D-036), next to the colour theme. Like the theme, choices stay
// on this device (localStorage) and DISPLAY_SCRIPT applies them before the page paints.
// High contrast also switches on by itself when the device asks for more contrast.
import { useEffect, useState } from "react";
import { ThemeSwitch } from "./theme-switch";

type TextSize = "normal" | "large" | "larger";
type Contrast = "standard" | "more";
import { CONTRAST_KEY, TEXT_KEY } from "./display-scripts";


function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private browsing can block storage; the choice still applies to this page.
  }
}

/** Sets or clears a data-* switch on the page root. */
function setRootFlag(name: "text" | "contrast", value: string | null) {
  const root = document.documentElement;
  if (value === null) delete root.dataset[name];
  else root.dataset[name] = value;
}

const group = "inline-flex rounded-full bg-zinc-100 p-0.5 text-xs ring-1 ring-zinc-200";
const option = "rounded-full px-2.5 py-1 font-medium text-zinc-600 hover:text-zinc-900 aria-pressed:bg-surface aria-pressed:text-zinc-900 aria-pressed:shadow-sm";

const SIZES: { value: TextSize; label: string; name: string }[] = [
  { value: "normal", label: "A", name: "Normal text" },
  { value: "large", label: "A+", name: "Large text" },
  { value: "larger", label: "A++", name: "Largest text" },
];

export function DisplaySettings() {
  const [size, setSize] = useState<TextSize | null>(null);
  const [contrast, setContrast] = useState<Contrast | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    // Reading the DOM once after mount; the server can't know this device's choices.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSize(root.dataset.text === "large" || root.dataset.text === "larger" ? root.dataset.text : "normal");
    setContrast(root.dataset.contrast === "more" ? "more" : "standard");
  }, []);

  function pickSize(value: TextSize) {
    setRootFlag("text", value === "normal" ? null : value);
    save(TEXT_KEY, value === "normal" ? null : value);
    setSize(value);
  }
  function toggleContrast() {
    const next: Contrast = contrast === "more" ? "standard" : "more";
    setRootFlag("contrast", next === "more" ? "more" : null);
    save(CONTRAST_KEY, next);
    setContrast(next);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Text size" className={group}>
        {SIZES.map((s) => (
          <button key={s.value} type="button" aria-pressed={size === s.value} title={s.name} onClick={() => pickSize(s.value)} className={option}>
            {s.label}
            <span className="sr-only"> {s.name.toLowerCase()}</span>
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={contrast === "more"} onClick={toggleContrast} className={`${group} ${option} px-3`}>
        High contrast
      </button>
      <ThemeSwitch />
    </div>
  );
}
