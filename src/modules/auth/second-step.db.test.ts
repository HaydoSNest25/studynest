import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { codeDestination, confirmPhone, maskEmail, methodsFor, SecondStepError, setChannel, startPhoneCheck } from "./second-step";

let db: Database;
let close: () => Promise<void>;
const texts: { to: string; body: string }[] = [];
const send = async (to: string, body: string) => {
  texts.push({ to, body });
};
const lastCode = () => /(\d{6})/.exec(texts.at(-1)!.body)![1]!;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "u1", name: "Sam", email: "sam@uni.edu.au", emailVerified: true });
});
afterAll(async () => close());

describe("second sign-in step choices", () => {
  it("confirms a mobile with a texted code, then offers text codes", async () => {
    await expect(startPhoneCheck(db, "u1", "02 6900 1234", send)).rejects.toBeInstanceOf(SecondStepError);
    expect(await startPhoneCheck(db, "u1", "0412 345 678", send)).toEqual({ masked: "04•• ••• 678" });
    expect(texts.at(-1)!.to).toBe("+61412345678");
    await expect(confirmPhone(db, "u1", "000000" === lastCode() ? "111111" : "000000")).rejects.toThrow(/isn't right/);
    await confirmPhone(db, "u1", lastCode());
    expect(await methodsFor(db, "u1")).toEqual({ app: false, email: null, sms: "04•• ••• 678" });
    expect(await codeDestination(db, "u1", "sms")).toEqual({ channel: "sms", to: "+61412345678" });
    expect(await codeDestination(db, "u1", "email")).toBeNull();
  });

  it("locks the check after 5 wrong codes and expires after 10 minutes", async () => {
    const t = new Date("2027-01-01T00:00:00Z");
    await startPhoneCheck(db, "u1", "0499 999 999", send, t);
    const wrong = lastCode() === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(confirmPhone(db, "u1", wrong, t)).rejects.toThrow(/isn't right/);
    await expect(confirmPhone(db, "u1", lastCode(), t)).rejects.toThrow(/Too many/);
    await startPhoneCheck(db, "u1", "0499 999 999", send, t);
    await expect(confirmPhone(db, "u1", lastCode(), new Date(t.getTime() + 11 * 60_000))).rejects.toThrow(/expired/);
  });

  it("limits how many texts can be sent", async () => {
    const t = new Date("2027-03-01T00:00:00Z");
    for (let i = 0; i < 5; i++) await startPhoneCheck(db, "u1", "0412 345 678", send, t);
    await expect(startPhoneCheck(db, "u1", "0412 345 678", send, t)).rejects.toThrow(/Too many text messages/);
  });

  it("turns email codes on and off, and removing text codes forgets the number", async () => {
    await setChannel(db, "u1", "email", true);
    expect((await methodsFor(db, "u1")).email).toBe(maskEmail("sam@uni.edu.au"));
    expect(maskEmail("sam@uni.edu.au")).toBe("s•••@uni.edu.au");
    await setChannel(db, "u1", "sms", false);
    const [u] = await db.select().from(users).where(eq(users.id, "u1"));
    expect(u).toMatchObject({ mfaSms: false, phoneNumber: null, phoneVerifiedAt: null, mfaEmail: true });
    await expect(setChannel(db, "u1", "sms", true)).rejects.toThrow(/Confirm your mobile/);
  });
});
