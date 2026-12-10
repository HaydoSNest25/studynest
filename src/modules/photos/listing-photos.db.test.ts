import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { hostProfiles, listings, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { addListingPhoto, listPhotos, makeCoverPhoto, MAX_PHOTOS, photoForViewer, removeListingPhoto } from "./listing-photos";
import { localDisk, type PhotoStore } from "./store";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
let listingId: number;

function segment(marker: number, payload: number[]) {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}
function jpeg(width: number, height: number, exif = "GPS -35.1,147.3") {
  return new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe1, [...exif].map((c) => c.charCodeAt(0))),
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x12, 0x34, 0xff, 0xd9,
  ]);
}
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".jpg"));

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "photos-"));
  store = localDisk(dir);
  for (const id of ["host", "other"]) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
    await db.insert(hostProfiles).values({ userId: id, status: "approved" });
  }
  [{ id: listingId }] = await db.insert(listings).values({ hostId: "host" }).returning({ id: listings.id });
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("listing photos", () => {
  it("stores a real JPEG without its location data", async () => {
    await addListingPhoto(db, store, "host", listingId, jpeg(1600, 1200));
    const [photo] = await listPhotos(db, listingId);
    expect(photo).toMatchObject({ width: 1600, height: 1200, contentType: "image/jpeg" });
    const stored = await store.get(photo!.storageKey);
    if (!stored || stored === "not-modified") throw new Error("missing file");
    const bytes = new Uint8Array(await new Response(stored.stream).arrayBuffer());
    expect(new TextDecoder("latin1").decode(bytes)).not.toContain("GPS");
  });

  it("refuses other hosts, non-JPEGs and tiny images", async () => {
    await expect(addListingPhoto(db, store, "other", listingId, jpeg(800, 600))).rejects.toThrow(/doesn't exist/);
    await expect(addListingPhoto(db, store, "host", listingId, new TextEncoder().encode("<svg/>"))).rejects.toThrow(/JPEG/);
    await expect(addListingPhoto(db, store, "host", listingId, jpeg(300, 200))).rejects.toThrow(/at least 400/);
    expect(await files()).toHaveLength(1); // nothing left behind
  });

  it("only shows photos to the host and to staff", async () => {
    const [photo] = await listPhotos(db, listingId);
    expect(await photoForViewer(db, photo!.id, { id: "host", roles: ["host"] })).not.toBeNull();
    expect(await photoForViewer(db, photo!.id, { id: "x", roles: ["staff"] })).not.toBeNull();
    expect(await photoForViewer(db, photo!.id, { id: "other", roles: ["host"] })).toBeNull();
    expect(await photoForViewer(db, photo!.id, { id: "s", roles: ["student"] })).toBeNull();
  });

  it("orders, sets the cover and removes photos with their files", async () => {
    await addListingPhoto(db, store, "host", listingId, jpeg(800, 600));
    const [first, second] = await listPhotos(db, listingId);
    await makeCoverPhoto(db, "host", second!.id);
    expect((await listPhotos(db, listingId)).map((p) => p.id)).toEqual([second!.id, first!.id]);
    await removeListingPhoto(db, store, "host", first!.id);
    expect(await listPhotos(db, listingId)).toHaveLength(1);
    expect(await files()).toHaveLength(1);
  });

  it(`stops at ${MAX_PHOTOS} photos`, async () => {
    while ((await listPhotos(db, listingId)).length < MAX_PHOTOS) await addListingPhoto(db, store, "host", listingId, jpeg(800, 600));
    await expect(addListingPhoto(db, store, "host", listingId, jpeg(800, 600))).rejects.toThrow(/up to 12/);
  });

  it("sends an approved listing back to review when photos change", async () => {
    await db.update(listings).set({ status: "approved" }).where(eq(listings.id, listingId));
    const [photo] = await listPhotos(db, listingId);
    await removeListingPhoto(db, store, "host", photo!.id);
    const [l] = await db.select({ status: listings.status }).from(listings).where(eq(listings.id, listingId));
    expect(l!.status).toBe("draft");
  });
});
