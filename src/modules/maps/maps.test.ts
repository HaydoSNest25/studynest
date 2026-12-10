import { describe, expect, it } from "vitest";
import { addressLine, approximateArea, googleGeocoder } from "./maps";

describe("maps", () => {
  it("builds an address line only when there's enough to find it", () => {
    expect(addressLine({ streetAddress: "12 Example St", suburb: "Turvey Park", town: "Wagga Wagga", postcode: "2650" })).toBe(
      "12 Example St, Turvey Park, Wagga Wagga NSW 2650, Australia",
    );
    expect(addressLine({ streetAddress: "1 Main St", suburb: "Wagga Wagga", town: "Wagga Wagga", postcode: null })).toBe("1 Main St, Wagga Wagga NSW, Australia");
    expect(addressLine({ streetAddress: null, suburb: "Turvey Park", town: null, postcode: null })).toBeNull();
  });

  it("snaps a home to the centre of its ~1 km square, so nearby homes share an area", () => {
    const a = approximateArea({ lat: -35.1234, lng: 147.3456 });
    const b = approximateArea({ lat: -35.1291, lng: 147.3402 });
    expect(a).toEqual({ lat: -35.125, lng: 147.345, radiusMetres: 900 });
    expect(b).toEqual(a);
    // The exact point is never the centre.
    expect(a.lat).not.toBe(-35.1234);
  });

  it("calls Google with an Australia-only lookup and reads the first result", async () => {
    let called = "";
    const fake = (async (url: URL) => {
      called = url.toString();
      return new Response(JSON.stringify({ status: "OK", results: [{ geometry: { location: { lat: -35.11, lng: 147.36 } } }] }));
    }) as unknown as typeof fetch;
    expect(await googleGeocoder("AIzaTEST", fake)("1 Main St")).toEqual({ lat: -35.11, lng: 147.36 });
    expect(called).toContain("components=country%3AAU");
  });

  it("treats no result or a point outside Australia as not found, and errors as errors", async () => {
    const reply = (body: object) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    expect(await googleGeocoder("k", reply({ status: "ZERO_RESULTS" }))("x")).toBeNull();
    expect(await googleGeocoder("k", reply({ status: "OK", results: [{ geometry: { location: { lat: 51.5, lng: 0 } } }] }))("x")).toBeNull();
    await expect(googleGeocoder("k", reply({ status: "OVER_QUERY_LIMIT" }))("x")).rejects.toThrow(/OVER_QUERY_LIMIT/);
  });
});

describe("search map pins", () => {
  it("puts rooms at their approximate area, never the home", async () => {
    const { pinsFor, parsePins } = await import("./maps");
    const raw = pinsFor([{ id: 7, latitude: -35.1234, longitude: 147.3456, weeklyPriceCents: 23000 }, { id: 8, latitude: null, longitude: null, weeklyPriceCents: 20000 }]);
    expect(raw).toBe("7,-35.125,147.345,23000");
    expect(parsePins(raw)).toEqual([{ id: 7, lat: -35.125, lng: 147.345, price: 23000 }]);
  });

  it("drops anything that isn't a sensible pin", async () => {
    const { parsePins } = await import("./maps");
    expect(parsePins("1,2,3,4;x,y;7,-35.1,147.3,-5;9,-35.1,147.3,20000<script>")).toEqual([]);
  });
});
