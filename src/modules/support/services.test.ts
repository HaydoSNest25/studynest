import { describe, expect, it } from "vitest";
import { SERVICE_GROUPS, telHref, URGENT } from "./services";

describe("support services", () => {
  it("every service has a way to reach it, and links are https or ours", () => {
    for (const s of [...URGENT, ...SERVICE_GROUPS.flatMap((g) => g.services)]) {
      expect(s.phone || s.url).toBeTruthy();
      if (s.url) expect(s.url).toMatch(/^(https:\/\/|\/)/);
    }
  });
  it("builds phone links", () => expect(telHref("13 11 14")).toBe("tel:131114"));
});
