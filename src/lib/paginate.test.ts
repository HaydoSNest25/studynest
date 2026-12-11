import { describe, expect, it } from "vitest";
import { pageHref, paginate } from "./paginate";

describe("paginate", () => {
  it("slices and clamps the page", () => {
    const rows = Array.from({ length: 30 }, (_, i) => i);
    expect(paginate(rows, "2", 25).rows).toEqual([25, 26, 27, 28, 29]);
    expect(paginate(rows, "9", 25).page).toBe(2);
    expect(paginate(rows, "abc", 25).page).toBe(1);
    expect(paginate([], undefined).pages).toBe(1);
  });
  it("keeps filters and drops notices in page links", () => {
    expect(pageHref("/admin/users", { q: "sam", ok: "Saved", page: "3" }, 2)).toBe("/admin/users?q=sam&page=2");
    expect(pageHref("/admin/users", {}, 1)).toBe("/admin/users");
  });
});
