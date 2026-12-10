import { describe, expect, it } from "vitest";
import { readQuery } from "./search";

describe("readQuery", () => {
  it("recognises account, booking and receipt numbers", () => {
    expect(readQuery(" ac 1234567 ")).toMatchObject({ account: "AC-1234567", bookingId: null, document: null });
    expect(readQuery("SN-BK-00012")).toMatchObject({ bookingId: 12, account: null });
    expect(readQuery("sn-bk12")).toMatchObject({ bookingId: 12 });
    expect(readQuery("SN-000123")).toMatchObject({ document: "SN-000123", bookingId: null });
    expect(readQuery("Robin")).toMatchObject({ account: null, bookingId: null, document: null, text: "Robin" });
  });

  it("caps long input", () => {
    expect(readQuery("x".repeat(500)).text).toHaveLength(100);
  });
});
