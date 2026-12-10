import "server-only";
import { getDb } from "@/db";
import { getCommercialSetting } from "@/modules/settings/commercial-settings";
import type { FeeGstTreatment, FeeRates } from "./calculator";

// Confirmed by the founder in docs/DECISIONS.md. Change only with his approval.
export const FEE_GST_TREATMENT: FeeGstTreatment = "inclusive"; // D-007, 10 Dec 2026

/** The fee and GST rates in force right now, from the versioned settings table. */
export async function currentFeeRates(): Promise<FeeRates> {
  const db = getDb();
  const [managementFeeBps, gstBps] = await Promise.all([
    getCommercialSetting(db, "management_fee_bps"),
    getCommercialSetting(db, "gst_rate_bps"),
  ]);
  return { managementFeeBps, gstBps, gst: FEE_GST_TREATMENT };
}
