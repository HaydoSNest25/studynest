// The numbers and next steps on an approved host's dashboard. Pure (no database)
// so every rule here is unit tested. Money is whole cents; the fee comes from the
// stored rates, never a constant.
import { feeOn, type FeeRates } from "@/modules/host-earnings/calculator";
import type { ListingStatus } from "@/modules/listings/listings";
import type { HostStatus } from "@/modules/hosts/onboarding";
import type { IdentityState } from "@/modules/identity/identity";
import type { PayoutState } from "@/modules/payouts/payouts";

type ListingSummary = {
  id: number;
  title: string | null;
  status: ListingStatus;
  studentPlaces: number;
  weeklyPriceCents: number | null;
};

export function hostDashboard(input: { listings: ListingSummary[]; rates: FeeRates }) {
  const live = input.listings.filter((l) => l.status === "approved");
  const livePlaces = live.reduce((n, l) => n + l.studentPlaces, 0);
  const weeklyGross = live.reduce((n, l) => n + (l.weeklyPriceCents ?? 0) * l.studentPlaces, 0);
  const weeklyFee = feeOn(weeklyGross, input.rates);
  const inReview = input.listings.filter((l) => l.status === "submitted").length;
  const needsChanges = input.listings.filter((l) => l.status === "changes_requested");

  return {
    livePlaces,
    liveListings: live.length,
    inReview,
    needsChanges: needsChanges.map((l) => ({ id: l.id, title: l.title })),
    weekly: { gross: weeklyGross, fee: weeklyFee, payout: weeklyGross - weeklyFee },
  };
}

export type JourneyStep = { key: string; label: string; detail: string; state: "done" | "current" | "upcoming" };

/**
 * The host's whole path from sign-up to getting paid, as one timeline. Optional
 * steps appear only when switched on (identity / payout are null otherwise).
 */
export function hostJourney(input: {
  status: HostStatus;
  identity: IdentityState | null;
  roomsSent: boolean;
  roomsLive: number;
  payout: PayoutState | null;
  /** Whether every adult in the home has a current clear police check. */
  policeClear: boolean;
}): JourneyStep[] {
  const approved = input.status === "approved";
  const raw: { key: string; label: string; detail: string; done: boolean }[] = [
    // Details count as done once sent (and not sent back for changes).
    { key: "details", label: "Your details", detail: "Four short sections", done: input.status !== "draft" && input.status !== "changes_requested" },
  ];
  if (input.identity !== null) {
    raw.push({ key: "id", label: "Photo ID", detail: "ID and selfie with Stripe", done: approved || input.identity === "passed" });
  }
  raw.push(
    { key: "review", label: "Team review", detail: input.identity === null ? "Includes a quick ID video call" : "Usually 2 business days", done: approved },
    { key: "police", label: "Police checks", detail: "Every adult in the home", done: input.policeClear },
    { key: "room", label: "Add a room", detail: "Photos, price and dates", done: input.roomsSent },
    { key: "live", label: "Room live", detail: "Approved for students", done: input.roomsLive > 0 },
  );
  if (input.payout !== null) raw.push({ key: "paid", label: "Get paid", detail: "Connect Stripe", done: input.payout === "ready" });
  if (input.status === "declined") return raw.map((s) => ({ key: s.key, label: s.label, detail: s.detail, state: s.done ? "done" : "upcoming" }));
  let currentSet = false;
  return raw.map((s) => {
    if (s.done) return { key: s.key, label: s.label, detail: s.detail, state: "done" };
    if (!currentSet) {
      currentSet = true;
      return { key: s.key, label: s.label, detail: s.detail, state: "current" };
    }
    return { key: s.key, label: s.label, detail: s.detail, state: "upcoming" };
  });
}
