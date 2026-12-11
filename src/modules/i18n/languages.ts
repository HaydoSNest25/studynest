// Languages offered on public pages (D-061). Pure, so the browser can use it.
// Chosen for the biggest groups of international and migrant students in Australia.
export const LANGUAGES = {
  en: { name: "English", english: "English", rtl: false },
  "zh-CN": { name: "简体中文", english: "Chinese (Simplified)", rtl: false },
  "zh-TW": { name: "繁體中文", english: "Chinese (Traditional)", rtl: false },
  hi: { name: "हिन्दी", english: "Hindi", rtl: false },
  ne: { name: "नेपाली", english: "Nepali", rtl: false },
  pa: { name: "ਪੰਜਾਬੀ", english: "Punjabi", rtl: false },
  bn: { name: "বাংলা", english: "Bengali", rtl: false },
  ur: { name: "اردو", english: "Urdu", rtl: true },
  si: { name: "සිංහල", english: "Sinhala", rtl: false },
  vi: { name: "Tiếng Việt", english: "Vietnamese", rtl: false },
  id: { name: "Bahasa Indonesia", english: "Indonesian", rtl: false },
  th: { name: "ไทย", english: "Thai", rtl: false },
  tl: { name: "Filipino", english: "Filipino", rtl: false },
  ko: { name: "한국어", english: "Korean", rtl: false },
  ja: { name: "日本語", english: "Japanese", rtl: false },
  ar: { name: "العربية", english: "Arabic", rtl: true },
  es: { name: "Español", english: "Spanish", rtl: false },
  pt: { name: "Português", english: "Portuguese", rtl: false },
} as const;

export type Lang = keyof typeof LANGUAGES;
export const TARGETS = (Object.keys(LANGUAGES) as Lang[]).filter((l) => l !== "en");
export const isTarget = (v: unknown): v is Exclude<Lang, "en"> => typeof v === "string" && v !== "en" && v in LANGUAGES;

/** Text worth translating: has letters, isn't huge. */
export function worthTranslating(s: string) {
  const t = s.trim();
  return t.length >= 2 && t.length <= 1000 && /\p{L}/u.test(t);
}
