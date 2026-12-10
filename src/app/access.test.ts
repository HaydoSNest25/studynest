// A safety net: every signed-in page, server action and private file route must
// check who is asking. Each file is read as text and must call one of the checks.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP = path.join(process.cwd(), "src/app");
const PRIVATE = ["admin", "host", "student", "account", "bookings", "agreements", "api", "maps"];
const CHECKS = /requireUser\(|getCurrentUser\(|requireStaff\(|getBookingByToken\(/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = PRIVATE.flatMap((top) => {
  try {
    return walk(path.join(APP, top));
  } catch {
    return [];
  }
}).filter((f) => /(?:^|\/)(page\.tsx|actions\.ts|route\.ts)$/.test(f));

describe("access checks", () => {
  it("finds the private files", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it.each(files.map((f) => [path.relative(APP, f)]))("%s checks who is asking", (rel) => {
    const text = readFileSync(path.join(APP, rel), "utf8");
    // A file may delegate to helpers in the same folder that do the check.
    expect(CHECKS.test(text) || /\/\/ access: /.test(text)).toBe(true);
  });
});
