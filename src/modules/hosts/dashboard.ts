// The numbers and next steps on an approved host's dashboard. Pure (no database)
// so every rule here is unit tested. Money is whole cents; the fee comes from the
// stored rates, never a constant.
import { feeOn, type FeeRates } from "@/modules/host-earnings/calculator";
import type { ListingStatus } from "@/modules/listings/listings";
import type { PayoutState } from "@/modules/payouts/payouts";

type ListingSummary = {
  id: number;
  title: string | null;
  status: ListingStatus;
  studentPlaces: number;
  weeklyPriceCents: number | null;
};

export type NextStep = { key: string; label: string; done: boolean; href?: string };

export function hostDashboard(
  input: { listings: ListingSummary[]; payout: PayoutState | null; rates: FeeRates },
) {
  const live = input.listings.filter((l) => l.status === "approved");
  const livePlaces = live.reduce((n, l) => n + l.studentPlaces, 0);
  const weeklyGross = live.reduce((n, l) => n + (l.weeklyPriceCents ?? 0) * l.studentPlaces, 0);
  const weeklyFee = feeOn(weeklyGross, input.rates);
  const inReview = input.listings.filter((l) => l.status === "submitted").length;
  const needsChanges = input.listings.filter((l) => l.status === "changes_requested");
  const sentEver = input.listings.some((l) => l.status !== "draft");

  const steps: NextStep[] = [
    { key: "approved", label: "Get approved as a host", done: true },
    { key: "room", label: "Add your first room", done: input.listings.length > 0 },
    { key: "send", label: "Send a room to our team for review", done: sentEver },
    { key: "live", label: "Have a room approved", done: live.length > 0 },
  ];
  // Payout setup is only a step where it's switched on (payout is null otherwise).
  if (input.payout !== null) {
    steps.push({ key: "payouts", label: "Set up payouts with Stripe", done: input.payout === "ready" });
  }

  return {
    livePlaces,
    liveListings: live.length,
    inReview,
    needsChanges: needsChanges.map((l) => ({ id: l.id, title: l.title })),
    weekly: { gross: weeklyGross, fee: weeklyFee, payout: weeklyGross - weeklyFee },
    steps,
    allDone: steps.every((s) => s.done),
  };
}
