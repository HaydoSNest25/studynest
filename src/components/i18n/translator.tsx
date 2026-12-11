"use client";
// Language picker and page translator for public pages (D-061). The page is built in
// English; after it loads, visible text is swapped for cached Google translations.
// Anything marked translate="no" is left alone. Choosing English puts every word back.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  isTarget,
  LANGUAGES,
  worthTranslating,
  type Lang,
} from "@/modules/i18n/languages";

const KEY = "sn-lang";
const ATTRS = ["placeholder", "aria-label", "alt", "title"] as const;
const SKIP =
  'script,style,noscript,code,pre,textarea,[translate="no"],.notranslate';
const BATCH_TEXTS = 100;
const BATCH_CHARS = 7000;

type Engine = { stop: () => void; limited: boolean };

function skipped(el: Element | null) {
  return !el || !!el.closest(SKIP);
}

function startEngine(lang: Exclude<Lang, "en">, onLimited: () => void): Engine {
  const cacheKey = `sn-tr-${lang}`;
  const cache = new Map<string, string>(
    Object.entries(
      JSON.parse(sessionStorage.getItem(cacheKey) ?? "{}") as Record<
        string,
        string
      >,
    ),
  );
  const texts = new Map<Text, { orig: string; shown?: string }>();
  const attrs = new Map<
    Element,
    Map<string, { orig: string; shown?: string }>
  >();
  const asked = new Set<string>();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const engine: Engine = { stop, limited: false };

  function swap(orig: string) {
    const key = orig.trim();
    const t = cache.get(key);
    return t ? orig.replace(key, t) : undefined;
  }

  function apply() {
    for (const [node, rec] of texts) {
      if (!node.isConnected) {
        texts.delete(node);
        continue;
      }
      const next = swap(rec.orig);
      if (next && node.nodeValue !== next) {
        rec.shown = next;
        node.nodeValue = next;
      }
    }
    for (const [el, map] of attrs) {
      if (!el.isConnected) {
        attrs.delete(el);
        continue;
      }
      for (const [name, rec] of map) {
        const next = swap(rec.orig);
        if (next && el.getAttribute(name) !== next) {
          rec.shown = next;
          el.setAttribute(name, next);
        }
      }
    }
  }

  function scan() {
    const wanted = new Set<string>();
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (
      let n = walker.nextNode() as Text | null;
      n;
      n = walker.nextNode() as Text | null
    ) {
      const value = n.nodeValue ?? "";
      const rec = texts.get(n);
      if (rec) {
        if (value !== rec.shown && value !== rec.orig) {
          rec.orig = value; // React changed the text: translate the new English
          rec.shown = undefined;
        }
      } else if (worthTranslating(value) && !skipped(n.parentElement)) {
        texts.set(n, { orig: value });
      } else continue;
      const key = texts.get(n)!.orig.trim();
      if (!cache.has(key)) wanted.add(key);
    }
    for (const el of document.body.querySelectorAll(
      ATTRS.map((a) => `[${a}]`).join(","),
    )) {
      if (skipped(el)) continue;
      let map = attrs.get(el);
      for (const name of ATTRS) {
        const value = el.getAttribute(name);
        if (!value || !worthTranslating(value)) continue;
        map ??= new Map();
        attrs.set(el, map);
        const rec = map.get(name);
        if (!rec) map.set(name, { orig: value });
        else if (value !== rec.shown && value !== rec.orig) {
          rec.orig = value;
          rec.shown = undefined;
        }
        const key = map.get(name)!.orig.trim();
        if (!cache.has(key)) wanted.add(key);
      }
    }
    apply();
    void fetchMissing([...wanted].filter((w) => !asked.has(w)));
  }

  async function fetchMissing(list: string[]) {
    while (list.length && !stopped) {
      const batch: string[] = [];
      let chars = 0;
      while (
        list.length &&
        batch.length < BATCH_TEXTS &&
        chars + list[0]!.length <= BATCH_CHARS
      ) {
        const t = list.shift()!;
        batch.push(t);
        chars += t.length;
        asked.add(t);
      }
      if (!batch.length) {
        list.shift();
        continue;
      }
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lang, texts: batch }),
        });
        const json = (await res.json()) as {
          translations?: Record<string, string>;
          limited?: boolean;
        };
        for (const [k, v] of Object.entries(json.translations ?? {}))
          cache.set(k, v);
        if (json.limited && !engine.limited) {
          engine.limited = true;
          onLimited();
        }
      } catch {
        // Network trouble: leave the English showing.
      }
      if (stopped) return;
      try {
        sessionStorage.setItem(
          cacheKey,
          JSON.stringify(Object.fromEntries([...cache].slice(-3000))),
        );
      } catch {
        // Storage full: the in-memory copy still works.
      }
      observer.disconnect();
      apply();
      observer.observe(document.body, OBSERVE);
    }
  }

  const OBSERVE = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS],
  };
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      observer.disconnect();
      scan();
      if (!stopped) observer.observe(document.body, OBSERVE);
    }, 200);
  });

  function stop() {
    stopped = true;
    clearTimeout(timer);
    observer.disconnect();
    for (const [node, rec] of texts)
      if (node.isConnected && rec.shown && node.nodeValue === rec.shown)
        node.nodeValue = rec.orig;
    for (const [el, map] of attrs)
      for (const [name, rec] of map)
        if (rec.shown && el.getAttribute(name) === rec.shown)
          el.setAttribute(name, rec.orig);
  }

  observer.disconnect();
  scan();
  observer.observe(document.body, OBSERVE);
  return engine;
}

function setDocumentLang(lang: Lang) {
  document.documentElement.lang = lang === "en" ? "en-AU" : lang;
  document.documentElement.dir = LANGUAGES[lang].rtl ? "rtl" : "ltr";
  document.body.style.paddingBottom = lang === "en" ? "" : "4rem"; // room for the notice bar
}

/** The language menu plus, when another language is chosen, the translator and its notice. */
export function LanguagePicker() {
  const [lang, setLang] = useState<Lang>("en");
  const [limited, setLimited] = useState(false);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration so the server and first render match
    if (isTarget(saved)) setLang(saved);
  }, []);

  useEffect(() => {
    setDocumentLang(lang);
    if (!isTarget(lang)) return;
    engine.current = startEngine(lang, () => setLimited(true));
    return () => {
      engine.current?.stop();
      engine.current = null;
      setLimited(false);
      setDocumentLang("en");
    };
  }, [lang]);

  function choose(next: Lang) {
    if (next === "en") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
    setLang(next);
  }

  return (
    <>
      <label className="relative inline-flex items-center" translate="no">
        <span className="sr-only">Language</span>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="pointer-events-none absolute start-2.5 size-4 text-zinc-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z" />
        </svg>
        <select
          value={lang}
          onChange={(e) => choose(e.target.value as Lang)}
          className="max-w-36 cursor-pointer appearance-none rounded-full border border-zinc-300 bg-surface py-1.5 ps-8 pe-3 text-sm font-medium text-zinc-700 hover:border-brand-300"
        >
          {(Object.keys(LANGUAGES) as Lang[]).map((l) => (
            <option key={l} value={l} lang={l}>
              {LANGUAGES[l].name}
            </option>
          ))}
        </select>
      </label>
      {/* Portalled to <body>: the sticky header's blur would otherwise pin this bar over the menu. */}
      {lang !== "en" &&
        createPortal(
          <div
            role="note"
            className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-surface/95 px-4 py-2 text-center text-sm text-zinc-700 shadow-lg backdrop-blur print:hidden"
          >
            {limited
              ? "Translation has reached this month's limit, so some text is still in English. "
              : "This page was translated automatically by Google. Some words may be wrong, and the English version is the one that applies. "}
            <button
              type="button"
              onClick={() => choose("en")}
              className="font-semibold text-brand-700 underline"
              translate="no"
            >
              Show in English
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
