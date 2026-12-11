import "server-only";
import { parseEnv } from "@/lib/env";
import { googleRouter, type Router } from "./travel";

/** The Google router when switched on (GOOGLE_ROUTES=on with a server key), else null. */
export function travelConfig(): { router: Router | null; dailyCap: number } {
  const env = parseEnv(process.env);
  return { router: env.GOOGLE_ROUTES === "on" && env.GOOGLE_MAPS_SERVER_KEY ? googleRouter(env.GOOGLE_MAPS_SERVER_KEY) : null, dailyCap: env.GOOGLE_ROUTES_DAILY_CAP };
}
