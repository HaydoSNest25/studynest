import { describe, expect, it } from "vitest";
import { gapStatus } from "./supply-analytics";

describe("gapStatus", () => {
  it("rates towns by students per live place", () => {
    expect(gapStatus(0, 0)).toBe("no_demand");
    expect(gapStatus(0, 3)).toBe("surplus");
    expect(gapStatus(3, 0)).toBe("shortage");
    expect(gapStatus(6, 3)).toBe("shortage");
    expect(gapStatus(4, 3)).toBe("tight");
    expect(gapStatus(3, 3)).toBe("balanced");
    expect(gapStatus(1, 3)).toBe("surplus");
  });
});
