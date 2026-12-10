import { describe, expect, it } from "vitest";
import { hostDashboard, hostJourney } from "./dashboard";

const rates = { managementFeeBps: 1300, gstBps: 1000, gst: "inclusive" as const };
const room = (id: number, status: string, places = 1, price: number | null = 25_000) => ({
  id,
  title: `Room ${id}`,
  status: status as never,
  studentPlaces: places,
  weeklyPriceCents: price,
});

describe("host dashboard", () => {
  it("counts only approved rooms as live and estimates the weekly payout from the stored fee", () => {
    const d = hostDashboard({
      listings: [room(1, "approved", 2, 25_000), room(2, "submitted"), room(3, "changes_requested"), room(4, "paused")],
      rates,
    });
    expect(d.livePlaces).toBe(2);
    expect(d.liveListings).toBe(1);
    expect(d.inReview).toBe(1);
    expect(d.needsChanges).toEqual([{ id: 3, title: "Room 3" }]);
    // $500 a week gross, 13% GST-inclusive fee = $65, host keeps $435.
    expect(d.weekly).toEqual({ gross: 50_000, fee: 6_500, payout: 43_500 });
  });

  it("is zero with no rooms", () => {
    expect(hostDashboard({ listings: [], rates }).weekly).toEqual({ gross: 0, fee: 0, payout: 0 });
  });
});

const states = (steps: ReturnType<typeof hostJourney>) => steps.map((s) => `${s.key}:${s.state}`);

describe("host journey", () => {
  it("starts on the details step, with ID and payouts only when switched on", () => {
    expect(states(hostJourney({ status: "draft", identity: null, roomsSent: false, roomsLive: 0, payout: null, policeClear: false }))).toEqual([
      "details:current",
      "review:upcoming",
      "police:upcoming",
      "room:upcoming",
      "live:upcoming",
    ]);
    expect(states(hostJourney({ status: "draft", identity: "not_started", roomsSent: false, roomsLive: 0, payout: "not_started", policeClear: false }))).toEqual([
      "details:current",
      "id:upcoming",
      "review:upcoming",
      "police:upcoming",
      "room:upcoming",
      "live:upcoming",
      "paid:upcoming",
    ]);
  });

  it("moves to photo ID and review once details are sent", () => {
    const sent = { status: "submitted" as const, roomsSent: false, roomsLive: 0, payout: null, policeClear: false };
    expect(states(hostJourney({ ...sent, identity: "in_progress" })).slice(0, 3)).toEqual(["details:done", "id:current", "review:upcoming"]);
    expect(states(hostJourney({ ...sent, identity: "passed" })).slice(0, 3)).toEqual(["details:done", "id:done", "review:current"]);
  });

  it("goes back to details when changes are asked for", () => {
    expect(hostJourney({ status: "changes_requested", identity: null, roomsSent: false, roomsLive: 0, payout: null, policeClear: false })[0]?.state).toBe("current");
  });

  it("asks for police checks after approval, before rooms go live", () => {
    const approved = { status: "approved" as const, identity: null, roomsSent: true, roomsLive: 0, payout: null };
    expect(states(hostJourney({ ...approved, policeClear: false })).slice(1, 3)).toEqual(["review:done", "police:current"]);
    expect(states(hostJourney({ ...approved, policeClear: true })).slice(2)).toEqual(["police:done", "room:done", "live:current"]);
  });

  it("finishes with a live room and payouts ready", () => {
    const all = hostJourney({ status: "approved", identity: "not_started", roomsSent: true, roomsLive: 1, payout: "ready", policeClear: true });
    expect(all.every((s) => s.state === "done")).toBe(true);
  });
});
