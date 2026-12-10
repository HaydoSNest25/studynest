import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, users } from "@/db/schema";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import { hostPhotoForViewer, hostPhotoState, photosToCheck, removeHostPhoto, reviewHostPhoto, setHostPhoto } from "./host-photo";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
const staff = { id: "staff1", roles: ["staff"] as const };

function segment(marker: number, payload: number[]) {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}
function jpeg(width: number, height: number) {
  return new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe1, [..."GPS -35.1,147.3"].map((c) => c.charCodeAt(0))),
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x12, 0x34, 0xff, 0xd9,
  ]);
}
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".jpg"));
const host = async () => (await db.select().from(hostProfiles).where(eq(hostProfiles.userId, "host")))[0]!;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "host-photos-"));
  store = localDisk(dir);
  for (const id of ["host", "other", "staff1"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  await db.insert(hostProfiles).values({ userId: "host", status: "submitted" });
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("host profile photo", () => {
  it("needs a host profile and a big enough real photo", async () => {
    await expect(setHostPhoto(db, store, "other", jpeg(400, 400))).rejects.toThrow(/About you/);
    await expect(setHostPhoto(db, store, "host", jpeg(200, 400))).rejects.toThrow(/at least 300/);
    await expect(setHostPhoto(db, store, "host", new Uint8Array([1, 2, 3]))).rejects.toThrow();
    expect(await files()).toEqual([]);
  });

  it("stores a new photo as waiting for a check, replacing the old file", async () => {
    await setHostPhoto(db, store, "host", jpeg(400, 400));
    expect(hostPhotoState(await host())).toBe("pending");
    expect(await photosToCheck(db)).toEqual([{ userId: "host" }]);
    await reviewHostPhoto(db, store, staff, "host", true);
    expect(hostPhotoState(await host())).toBe("approved");
    await setHostPhoto(db, store, "host", jpeg(500, 500));
    expect(hostPhotoState(await host())).toBe("pending"); // a new photo needs a new check
    expect((await files()).length).toBe(1);
  });

  it("only the host and staff can see it", async () => {
    expect(await hostPhotoForViewer(db, "host", { id: "host", roles: ["host"] })).toMatch(/^hosts\//);
    expect(await hostPhotoForViewer(db, "host", staff)).toMatch(/^hosts\//);
    expect(await hostPhotoForViewer(db, "host", { id: "other", roles: ["student"] })).toBeNull();
  });

  it("staff can remove an unsuitable photo, and hosts can remove their own", async () => {
    await expect(reviewHostPhoto(db, store, { id: "host", roles: ["host"] }, "host", true)).rejects.toThrow(/Only the team/);
    await reviewHostPhoto(db, store, staff, "host", false);
    expect(hostPhotoState(await host())).toBe("none");
    expect(await files()).toEqual([]);
    await setHostPhoto(db, store, "host", jpeg(400, 400));
    await removeHostPhoto(db, store, "host");
    expect(await files()).toEqual([]);
    const actions = (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, "host"))).map((r) => r.a);
    expect(actions).toEqual(expect.arrayContaining(["host.photo_changed", "host.photo_approved", "host.photo_rejected", "host.photo_removed"]));
  });
});
