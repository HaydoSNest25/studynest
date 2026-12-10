"use client";

import { useEffect, useState } from "react";

// Light, dark or follow the device. The choice is kept on this device only
// (localStorage), never sent to us. THEME_SCRIPT applies it before the page
// paints, so there is no flash of the wrong colours.
type Theme = "system" | "light" | "dark";
const KEY = "studynest-theme";

export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function apply(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Private browsing can block storage; the choice still applies to this page.
  }
}

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    // Reading the DOM once after mount; the server can't know the device setting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(t === "light" || t === "dark" ? t : "system");
  }, []);
  return (
    <div role="group" aria-label="Colour theme" className="inline-flex rounded-full bg-zinc-100 p-0.5 text-xs ring-1 ring-zinc-200">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={theme === o.value}
          onClick={() => {
            apply(o.value);
            setTheme(o.value);
          }}
          className="rounded-full px-2.5 py-1 font-medium text-zinc-600 hover:text-zinc-900 aria-pressed:bg-surface aria-pressed:text-zinc-900 aria-pressed:shadow-sm"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
