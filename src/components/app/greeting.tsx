"use client";
// "G'day" in English, or hello in the language the person picked on the public site
// (Hayden, 12 Dec). Fixed words, no translation service involved.
import { useEffect, useState } from "react";
import { isTarget, LANGUAGES, type Lang } from "@/modules/i18n/languages";

const HELLO: Record<Lang, string> = {
  en: "G'day",
  "zh-CN": "你好",
  "zh-TW": "你好",
  hi: "नमस्ते",
  ne: "नमस्ते",
  pa: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ",
  bn: "নমস্কার",
  ur: "السلام علیکم",
  si: "ආයුබෝවන්",
  vi: "Xin chào",
  id: "Halo",
  th: "สวัสดี",
  tl: "Kumusta",
  ko: "안녕하세요",
  ja: "こんにちは",
  ar: "مرحبا",
  es: "Hola",
  pt: "Olá",
};

export function Greeting({ name }: { name: string }) {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    const saved = localStorage.getItem("sn-lang");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read after hydration so the server and first render match
    if (isTarget(saved)) setLang(saved);
  }, []);
  return (
    <>
      <span translate="no" lang={lang === "en" ? undefined : lang} dir={LANGUAGES[lang].rtl ? "rtl" : undefined}>{HELLO[lang]}</span>, <span translate="no">{name}</span>
    </>
  );
}
