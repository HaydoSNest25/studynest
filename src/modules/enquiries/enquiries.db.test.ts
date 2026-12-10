import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { enquiries } from "@/db/schema";
import type { Email } from "@/modules/email/send-email";
import { resetAndMigrate } from "../../../tests/db-setup";
import { LIMITS, submitEnquiry } from "./enquiries";

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
});
afterAll(async () => close());

const valid = {
  topic: "hosting",
  name: "Pat Host",
  email: "pat@example.com",
  phone: "",
  town: "Wagga Wagga",
  message: "I have a spare room near the campus. <b>How</b> do I start?",
};

describe("contact enquiries", () => {
  it("saves a valid enquiry and emails the team, with HTML escaped", async () => {
    const sent: Email[] = [];
    const result = await submitEnquiry(db, valid, { to: "team@example.com", send: async (e) => void sent.push(e) });
    expect(result).toEqual({ ok: true });
    const rows = await db.select().from(enquiries);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ topic: "hosting", phone: null, town: "Wagga Wagga", status: "new" });
    expect(sent[0]!.to).toBe("team@example.com");
    expect(sent[0]!.html).toContain("&lt;b&gt;How&lt;/b&gt;");
  });

  it("explains what is wrong with each field", async () => {
    const result = await submitEnquiry(db, { ...valid, topic: "admin", email: "nope", message: "hi" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["email", "message", "topic"]);
  });

  it("keeps the enquiry when the email fails", async () => {
    const result = await submitEnquiry(
      db,
      { ...valid, email: "other@example.com" },
      { to: "team@example.com", send: async () => Promise.reject(new Error("down")) },
    );
    expect(result).toEqual({ ok: true });
  });

  it("limits repeated messages from one sender", async () => {
    const email = "flood@example.com";
    for (let i = 0; i < LIMITS.perEmailPerHour; i++) {
      expect((await submitEnquiry(db, { ...valid, email })).ok).toBe(true);
    }
    expect((await submitEnquiry(db, { ...valid, email: "FLOOD@example.com" })).ok).toBe(false);
    // An hour later they can write again.
    const later = new Date(Date.now() + 61 * 60 * 1000);
    expect((await submitEnquiry(db, { ...valid, email }, undefined, later)).ok).toBe(true);
  });
});
