import { describe, expect, it } from "vitest";
import { hostDashboard } from "./dashboard";

const rates = { managementFeeBps: 1300, gstBps: 1000, gst: "inclusive" as const };
const room = (id: number, status: string, places = 1, price: number | null = 25_000) => ({
  id,
  title: `Room ${id}`,
  status: status as never,
  studentPlaces: places,
  weeklyPriceCents: price,
});

describe("host dashboard", () => {
  it("starts with clear next steps for a new host", () => {
    const d = hostDashboard({ listings: [], payout: null, rates });
    expect(d.steps.map((s) => [s.key, s.done])).toEqual([
      ["approved", true],
      ["room", false],
      ["send", false],
      ["live", false],
    ]);
    expect(d.allDone).toBe(false);
    expect(d.weekly).toEqual({ gross: 0, fee: 0, payout: 0 });
  });

  it("counts only approved rooms as live and estimates the weekly payout from the stored fee", () => {
    const d = hostDashboard({
      listings: [room(1, "approved", 2, 25_000), room(2, "submitted"), room(3, "changes_requested"), room(4, "paused")],
      payout: "in_progress",
      rates,
    });
    expect(d.livePlaces).toBe(2);
    expect(d.liveListings).toBe(1);
    expect(d.inReview).toBe(1);
    expect(d.needsChanges).toEqual([{ id: 3, title: "Room 3" }]);
    // $500 a week gross, 13% GST-inclusive fee = $65, host keeps $435.
    expect(d.weekly).toEqual({ gross: 50_000, fee: 6_500, payout: 43_500 });
    expect(d.steps.find((s) => s.key === "payouts")).toEqual({ key: "payouts", label: "Set up payouts with Stripe", done: false });
    expect(d.allDone).toBe(false);
  });

  it("is all done once a room is live and payouts are ready", () => {
    const d = hostDashboard({ listings: [room(1, "approved")], payout: "ready", rates });
    expect(d.allDone).toBe(true);
  });
});
