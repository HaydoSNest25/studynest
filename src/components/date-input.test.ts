import { describe, expect, it } from "vitest";
import { monthGrid } from "./date-input";

describe("monthGrid", () => {
  it("starts on the Monday on or before the 1st and has 42 days", () => {
    const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(g).toHaveLength(42);
    expect(g[0]!.getDate()).toBe(30);
    expect(g[1]!.getDate()).toBe(1);
    expect(g[0]!.getDay()).toBe(1);
  });
});
