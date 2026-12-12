import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { staffPhotos, studentProfiles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { ownAvatarUrl, setStaffPhoto } from "./avatar";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["stu", "staff1", "plain"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
});
afterAll(async () => close());

describe("account menu photo (D-078)", () => {
  it("uses the team photo for staff, the student's own photo for students, and none otherwise", async () => {
    await db.insert(staffPhotos).values({ userId: "staff1", photoKey: "staff/abc123456789.jpg" });
    await db.insert(studentProfiles).values({ userId: "stu", photoKey: "students/xyz987654321.jpg" });
    expect(await ownAvatarUrl(db, { id: "staff1", roles: ["staff"] })).toBe("/api/staff-photos/staff1?v=23456789.jpg");
    expect(await ownAvatarUrl(db, { id: "stu", roles: ["student"] })).toBe("/api/student-photos/stu?v=87654321.jpg");
    expect(await ownAvatarUrl(db, { id: "plain", roles: ["student"] })).toBeNull();
  });

  it("only the team can add a team photo", async () => {
    const store = { put: async () => {}, get: async () => null, remove: async () => {} };
    await expect(setStaffPhoto(db, store as never, { id: "stu", roles: ["student"] }, new Uint8Array([1]))).rejects.toThrow(/Only the StudyNest team/);
  });
});
