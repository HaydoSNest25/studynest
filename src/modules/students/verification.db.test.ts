import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { studentVerifications, userRoles, users } from "@/db/schema";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import {
  confirmEmailCode,
  listVerifications,
  pendingStudentDocuments,
  removeStudentDocument,
  reviewStudentDocument,
  startEmailCheck,
  studentDocFileForStaff,
  uploadStudentDocument,
  verificationState,
  verifiedStudents,
} from "./verification";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
const staff = { id: "staff1", roles: ["staff"] as const };
const pdf = new TextEncoder().encode("%PDF-1.7 enrolment letter");
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => /\.(pdf|png|jpg)$/.test(String(f)));

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "student-docs-"));
  store = localDisk(dir);
  for (const id of ["ana", "ben", "cal", "staff1", "hosty"]) {
    await db.insert(users).values({ id, name: `${id} Person`, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role: id === "hosty" ? "host" : id === "staff1" ? "staff" : "student" });
  }
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("institution email code", () => {
  it("only accepts .edu.au addresses and student accounts", async () => {
    await expect(startEmailCheck(db, "ana", "ana@gmail.com")).rejects.toThrow(/\.edu\.au/);
    await expect(startEmailCheck(db, "hosty", "h@csu.edu.au")).rejects.toThrow(/Only student accounts/);
  });

  it("verifies with the right code, for 12 months, and never stores the code", async () => {
    const now = new Date("2027-01-10T00:00:00Z");
    const { code, email } = await startEmailCheck(db, "ana", "  Ana@Student.CSU.edu.au ", now);
    expect(email).toBe("ana@student.csu.edu.au");
    const [row] = await db.select().from(studentVerifications).where(eq(studentVerifications.userId, "ana"));
    expect(row!.codeHash).not.toContain(code);
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(confirmEmailCode(db, "ana", wrong, now)).rejects.toThrow(/4 tries left/);
    await confirmEmailCode(db, "ana", code.slice(0, 3) + " " + code.slice(3), now);
    const state = verificationState(await listVerifications(db, "ana"), now);
    expect(state).toMatchObject({ state: "verified", method: "institution_email", renewSoon: false });
    expect(state.state === "verified" && state.expiresAt.toISOString()).toBe("2028-01-10T00:00:00.000Z");
    expect(verificationState(await listVerifications(db, "ana"), new Date("2028-01-11"))).toMatchObject({ state: "unverified" });
    expect([...(await verifiedStudents(db, ["ana", "ben"], now))]).toEqual(["ana"]);
  });

  it("won't verify a second account with the same email", async () => {
    await expect(startEmailCheck(db, "ben", "ana@student.csu.edu.au", new Date("2027-02-01"))).rejects.toThrow(/another account/);
  });

  it("expires codes and locks after five wrong tries", async () => {
    const now = new Date("2027-01-10T00:00:00Z");
    const { code } = await startEmailCheck(db, "ben", "ben@csu.edu.au", now);
    await expect(confirmEmailCode(db, "ben", code, new Date(now.getTime() + 31 * 60_000))).rejects.toThrow(/expired/);
    const again = await startEmailCheck(db, "ben", "ben@csu.edu.au", now);
    const wrong = again.code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(confirmEmailCode(db, "ben", wrong, now)).rejects.toThrow();
    await expect(confirmEmailCode(db, "ben", again.code, now)).rejects.toThrow(/Too many/);
  });
});

describe("student documents", () => {
  it("lets staff check a document, then deletes the file", async () => {
    await uploadStudentDocument(db, store, "cal", "enrolment_letter", pdf);
    await uploadStudentDocument(db, store, "cal", "student_id_card", pdf);
    expect(await files()).toHaveLength(2);
    const [first, second] = await pendingStudentDocuments(db);
    await removeStudentDocument(db, store, "cal", second!.id);
    expect(await files()).toHaveLength(1);

    expect(await studentDocFileForStaff(db, { id: "ben", roles: ["student"] }, first!.id)).toBeNull();
    expect(await studentDocFileForStaff(db, staff, first!.id)).toMatchObject({ contentType: "application/pdf" });
    await expect(reviewStudentDocument(db, store, staff, { verificationId: first!.id, decision: "reject", note: "ID 12345678 unclear" })).rejects.toThrow(/numbers/);

    await reviewStudentDocument(db, store, staff, { verificationId: first!.id, decision: "accept", note: null }, new Date("2027-03-01T00:00:00Z"));
    expect(await files()).toHaveLength(0);
    expect(await studentDocFileForStaff(db, staff, first!.id)).toBeNull();
    const [row] = await db.select().from(studentVerifications).where(eq(studentVerifications.id, first!.id));
    expect(row).toMatchObject({ status: "verified", storageKey: null, reviewedBy: "staff1" });
    expect(row!.fileDeletedAt).not.toBeNull();
    await expect(reviewStudentDocument(db, store, staff, { verificationId: first!.id, decision: "reject", note: "x" })).rejects.toThrow(/already been checked/);
  });

  it("rejects files that aren't PDFs or images, and staff can't check their own", async () => {
    await expect(uploadStudentDocument(db, store, "cal", "enrolment_letter", new TextEncoder().encode("<html>"))).rejects.toThrow(/PDF, JPEG or PNG/);
    await db.insert(userRoles).values({ userId: "staff1", role: "student" });
    await uploadStudentDocument(db, store, "staff1", "placement_letter", pdf);
    const [own] = (await pendingStudentDocuments(db)).filter((d) => d.userId === "staff1");
    await expect(reviewStudentDocument(db, store, staff, { verificationId: own!.id, decision: "accept", note: null })).rejects.toThrow(/Someone else/);
  });
});
