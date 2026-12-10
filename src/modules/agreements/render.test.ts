import { describe, expect, it } from "vitest";
import { LODGER_V1 } from "./templates/lodger-v1";
import { render, sameName, sha256 } from "./render";

const values = {
  host_name: "Harper Host", student_name: "Jordan Student", address: "7 Hidden Lane, Kooringal NSW 2650", room_title: "Garden room",
  start_date: "15 February 2027", end_date: "13 September 2027", weeks: "30", weekly_rent: "$220.00", bills: "Bills are included.",
  other_charges: "None.", bond: "No bond is taken.", house_rules: "No parties.", notice_weeks: "2", stra: "Not needed.", payment_terms: "Rent is paid weekly.",
};

describe("agreement text", () => {
  it("fills every placeholder in the lodger template", () => {
    const text = render(LODGER_V1, values);
    expect(text).not.toMatch(/\{\{/);
    expect(text).toContain("Rent is $220.00 a week.");
    expect(sha256(text)).toHaveLength(64);
  });
  it("refuses to render with a value missing", () => {
    expect(() => render(LODGER_V1, { ...values, address: " " })).toThrow(/address/);
  });
  it("matches typed names loosely", () => {
    expect(sameName(" jordan  student.", "Jordan Student")).toBe(true);
    expect(sameName("Jordan", "Jordan Student")).toBe(false);
  });
});
