import { describe, expect, it } from "vitest";
import { averageAspects, parseAspects } from "./review-aspects";

describe("review aspects", () => {
  it("needs every aspect for the side, each a whole number 1-5", () => {
    const form: Record<string, string> = { aspect_tidiness: "5", aspect_communication: "4", aspect_house_rules: "5", aspect_payments: "3" };
    expect(parseAspects("host", (n) => form[n])).toEqual({ ok: true, aspects: { tidiness: 5, communication: 4, house_rules: 5, payments: 3 } });
    expect(parseAspects("host", (n) => ({ ...form, aspect_payments: "6" })[n])).toMatchObject({ ok: false, error: /Paid rent on time/ });
    expect(parseAspects("student", (n) => form[n])).toMatchObject({ ok: false });
  });

  it("averages to one decimal and leaves out aspects nobody rated", () => {
    const rows: { aspects: Record<string, number> | null }[] = [{ aspects: { accuracy: 5, cleanliness: 4 } }, { aspects: { accuracy: 4 } }, { aspects: null }];
    expect(averageAspects(rows, "student")).toEqual([
      { key: "accuracy", label: "Room as described", average: 4.5, count: 2 },
      { key: "cleanliness", label: "Cleanliness", average: 4, count: 1 },
    ]);
  });
});
