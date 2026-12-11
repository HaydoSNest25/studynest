import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { hostProfiles, listings, profiles, users } from "@/db/schema";
import { startSupportConversation, sendMessage } from "@/modules/messaging/messaging";
import { resetAndMigrate } from "../../../tests/db-setup";
import { personalDataExport } from "./host-data";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["host1", "staff1"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  await db.insert(profiles).values({ userId: "host1", givenName: "Ann", familyName: "Host", phone: "0412345678" });
  await db.insert(hostProfiles).values({ userId: "host1", status: "approved", about: "Hi", photoKey: "hosts/secret.jpg" });
  await db.insert(listings).values({ hostId: "host1", title: "Sunny room", streetAddress: "1 Main St" });
});
afterAll(async () => close());

describe("download my data", () => {
  it("includes the person's details, listings and messages, but no internal keys", async () => {
    const c = await startSupportConversation(db, { id: "host1", roles: ["host"] }, { subject: "Hello", body: "A question" });
    await sendMessage(db, { id: "staff1", roles: ["staff"] }, c.id, "An answer");
    const data = (await personalDataExport(db, "host1"))!;
    expect(data.account).toMatchObject({ email: "host1@example.com" });
    expect(data.personalDetails).toEqual({ givenName: "Ann", familyName: "Host", phone: "0412345678", gender: null, genderDescribed: null, pronouns: null });
    expect(data.hosting).toMatchObject({ about: "Hi", hasProfilePhoto: true, status: "approved" });
    expect(data.listings).toEqual([expect.objectContaining({ title: "Sunny room", streetAddress: "1 Main St", photos: 0 })]);
    expect(data.conversations[0]!.messages).toEqual([
      expect.objectContaining({ body: "A question", fromMe: true, fromStaff: false }),
      expect.objectContaining({ body: "An answer", fromMe: false, fromStaff: true }),
    ]);
    const text = JSON.stringify(data);
    expect(text).not.toContain("hosts/secret.jpg");
    expect(text).not.toContain("hostId");
    expect(await personalDataExport(db, "nobody")).toBeNull();
  });
});
