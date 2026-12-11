import { connection } from "next/server";
import { getDb } from "@/db";
import { pickAd, type AdSlotKey } from "@/modules/marketing/marketing";
import { AdCard } from "./ad-card";

/** Shows one live ad for a space, or nothing. Wrap in <Suspense fallback={null}>. */
export async function AdSpot({ slot, className }: { slot: AdSlotKey; className?: string }) {
  await connection();
  let ad = null;
  try {
    ad = await pickAd(getDb(), slot);
  } catch (error) {
    console.error("Ad space failed to load", error);
  }
  if (!ad) return null;
  return (
    <div className={className}>
      <AdCard ad={ad} />
    </div>
  );
}
