// Structured access features (D-019). Students choose what they need; listings say
// what they offer. The same list drives search filters and matching. An assistance
// animal is NOT a pet: it is never matched against a home's "pets allowed" answer.
import { z } from "zod";
import { accessFeature } from "@/db/schema";
import type { AccessFeature } from "./labels";

export { ACCESS_NEED, ACCESS_OFFER, type AccessFeature } from "./labels";

/** Checkbox values from a form: keeps only known features, no repeats. */
export const accessListSchema = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]))
  .transform((v) => [...new Set(v.filter((x): x is AccessFeature => (accessFeature.enumValues as readonly string[]).includes(x)))]);

/** Needs a home doesn't say it offers. */
export const unmetNeeds = (needs: readonly AccessFeature[] | null | undefined, offers: readonly AccessFeature[] | null | undefined) =>
  (needs ?? []).filter((n) => !(offers ?? []).includes(n));
