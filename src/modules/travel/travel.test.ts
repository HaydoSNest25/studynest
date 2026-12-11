import { describe, expect, it } from "vitest";
import { directionsLink, estimateLeg, googleRouter, nextWeekdayMorning, practical, straightKm } from "./travel";

const uni = { lat: -35.0586, lng: 147.3486 }; // around CSU Wagga
const town = { lat: -35.1082, lng: 147.3598 }; // around Wagga centre

describe("estimates", () => {
  it("uses road detours and typical speeds, never guesses public transport", () => {
    expect(straightKm(uni, town)).toBeCloseTo(5.6, 1);
    const walk = estimateLeg(town, uni, "walk");
    expect(walk).toMatchObject({ source: "estimate", km: 7.3 });
    expect(walk.minutes).toBeGreaterThan(80);
    expect(estimateLeg(town, uni, "bike").minutes).toBeLessThan(35);
    expect(estimateLeg(town, uni, "transit")).toEqual({ mode: "transit", minutes: null, km: null, source: "none" });
    expect(practical(estimateLeg(town, uni, "drive"))).toBe("great");
  });
  it("picks the next weekday morning for timetables", () => {
    expect(nextWeekdayMorning(new Date("2027-03-05T10:00:00Z")).toISOString()).toBe("2027-03-07T21:00:00.000Z"); // Fri -> Mon 8am
    expect(nextWeekdayMorning(new Date("2027-03-02T10:00:00Z")).toISOString()).toBe("2027-03-02T21:00:00.000Z"); // Tue -> Wed 8am
  });
  it("builds a free directions link", () => {
    expect(directionsLink({ lat: -35.1, lng: 147.36 }, "CSU Wagga", "transit")).toContain("travelmode=transit");
  });
});

describe("googleRouter", () => {
  it("asks for a traffic-unaware matrix and reads the answer", async () => {
    let sent: { headers: Record<string, string>; body: Record<string, unknown> } | null = null;
    const fake = (async (_url: string, init: RequestInit) => {
      sent = { headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify([{ originIndex: 0, destinationIndex: 0, condition: "ROUTE_EXISTS", duration: "754s", distanceMeters: 6900 }]));
    }) as unknown as typeof fetch;
    const r = await googleRouter("AIzaTEST", fake)(town, uni, "drive", new Date());
    expect(r).toEqual({ seconds: 754, metres: 6900 });
    expect(sent!.headers["X-Goog-Api-Key"]).toBe("AIzaTEST");
    expect(sent!.body).toMatchObject({ travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" });
  });
  it("returns null when there is no route", async () => {
    const fake = (async () => new Response(JSON.stringify([{ condition: "ROUTE_NOT_FOUND" }]))) as unknown as typeof fetch;
    expect(await googleRouter("k", fake)(town, uni, "transit", new Date())).toBeNull();
  });
});
