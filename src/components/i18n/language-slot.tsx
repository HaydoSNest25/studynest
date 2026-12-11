import { connection } from "next/server";
import { translationOn } from "@/modules/i18n/server";
import { LanguagePicker } from "./translator";

/** Shows the language menu only when translation is switched on. Wrap in <Suspense fallback={null}>. */
export async function LanguageSlot() {
  await connection();
  return translationOn() ? <LanguagePicker /> : null;
}
