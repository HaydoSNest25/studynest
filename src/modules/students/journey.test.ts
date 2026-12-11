import { describe, expect, it } from "vitest";
import { studentJourney } from "./journey";

const none = { profileDone: false, verified: false, applied: false, offered: false, booked: false, staying: false };
const states = (p: typeof none) => studentJourney(p).map((s) => s.state);

describe("student journey", () => {
  it("starts with the profile", () => expect(states(none)).toEqual(["current", "upcoming", "upcoming", "upcoming", "upcoming"]));
  it("moves along as things happen", () => {
    expect(states({ ...none, profileDone: true, verified: true, applied: true })).toEqual(["done", "done", "done", "current", "upcoming"]);
    expect(states({ ...none, profileDone: true, verified: true, booked: true, staying: true })).toEqual(["done", "done", "done", "done", "done"]);
  });
  it("can show the check still to do while later steps are done", () => {
    expect(states({ ...none, profileDone: true, applied: true })).toEqual(["done", "current", "done", "upcoming", "upcoming"]);
  });
});
