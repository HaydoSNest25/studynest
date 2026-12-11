import { describe, expect, it } from "vitest";
import { parseScheduleView, scheduleSlice, SCHEDULE_PAGE } from "./schedule";

const rows = [
  ...Array.from({ length: 3 }, () => ({ status: "paid" as const })),
  { status: "cancelled" as const },
  ...Array.from({ length: 20 }, () => ({ status: "due" as const })),
];

describe("rent schedule tabs and pages", () => {
  it("splits upcoming from past and pages them", () => {
    expect(scheduleSlice(rows, "upcoming", 1)).toMatchObject({ total: 20, pages: 3, page: 1 });
    expect(scheduleSlice(rows, "upcoming", 1).rows).toHaveLength(SCHEDULE_PAGE);
    expect(scheduleSlice(rows, "past", 1)).toMatchObject({ total: 4, pages: 1 });
    expect(scheduleSlice(rows, "all", 99)).toMatchObject({ page: 3, total: 24 });
  });
  it("defaults to upcoming", () => {
    expect(parseScheduleView(undefined)).toBe("upcoming");
    expect(parseScheduleView("past")).toBe("past");
    expect(parseScheduleView("bogus")).toBe("upcoming");
  });
});
