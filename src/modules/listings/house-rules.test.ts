import { describe, expect, it } from "vitest";
import { clock, curfewReasonable, houseRuleLines } from "./house-rules";
import { listingDraftSchema } from "./listings";

const none = { accommodationType: "room_in_home", quietFrom: null, quietTo: null, guests: null, curfew: null, smokingAllowed: null, petsAllowed: null, houseRules: null };

describe("house rules", () => {
  it("formats times", () => {
    expect(clock("22:30")).toBe("10:30pm");
    expect(clock("07:00")).toBe("7am");
    expect(clock("00:00")).toBe("midnight");
  });
  it("only allows a reasonable curfew", () => {
    expect(curfewReasonable("21:00")).toBe(true);
    expect(curfewReasonable("01:30")).toBe(true);
    expect(curfewReasonable("20:59")).toBe(false);
    expect(curfewReasonable("03:00")).toBe(false);
  });
  it("writes plain lines, curfew only for rooms in a home", () => {
    expect(houseRuleLines({ ...none, quietFrom: "22:00", quietTo: "07:00", guests: "daytime", curfew: "23:00", smokingAllowed: false, houseRules: "Wash up after dinner." })).toEqual([
      "Quiet hours from 10pm to 7am.",
      "Daytime guests only.",
      "Home by 11pm (curfew), unless agreed with the host beforehand.",
      "No smoking.",
      "Wash up after dinner.",
    ]);
    expect(houseRuleLines({ ...none, accommodationType: "granny_flat", curfew: "23:00" })).toEqual([]);
  });
  it("the listing form refuses curfews for granny flats and early ones", () => {
    const issues = (v: Record<string, string>) => {
      const r = listingDraftSchema.safeParse({ studentPlaces: "1", ...v });
      return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
    };
    expect(issues({ accommodationType: "granny_flat", curfew: "23:00" })).toContain("curfew");
    expect(issues({ accommodationType: "room_in_home", curfew: "19:00" })).toContain("curfew");
    expect(issues({ accommodationType: "room_in_home", curfew: "22:00" })).toEqual([]);
    expect(issues({ quietFrom: "22:00" })).toContain("quietTo");
  });
});
