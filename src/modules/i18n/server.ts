import "server-only";
import { parseEnv } from "@/lib/env";
import { googleTranslator, type Translator } from "./translate";

export function translateConfig(): { translator: Translator | null; monthlyCap: number } {
  const env = parseEnv(process.env);
  const key = env.GOOGLE_TRANSLATE_KEY ?? env.GOOGLE_MAPS_SERVER_KEY;
  return { translator: env.GOOGLE_TRANSLATE === "on" && key ? googleTranslator(key) : null, monthlyCap: env.GOOGLE_TRANSLATE_MONTHLY_CAP };
}

export const translationOn = () => translateConfig().translator !== null;
