import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { openErrors, recordError, resolveError, takeUnnotified } from "./errors";

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "staff1", name: "Sam", email: "s@example.com", emailVerified: true });
});
afterAll(async () => close());

describe("error log (D-038)", () => {
  it("groups the same problem on the same page, and reopens after a fix if it happens again", async () => {
    await recordError(db, { error: new Error("Booking 12 not found"), path: "/bookings/12", kind: "render" });
    await recordError(db, { error: new Error("Booking 99 not found"), path: "/bookings/99", kind: "render" });
    await recordError(db, { error: { digest: "NEXT_REDIRECT;push;/x" }, path: "/x", kind: "render" });
    let open = await openErrors(db);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ route: "/bookings/[id]", count: 2 });

    expect(await takeUnnotified(db)).toHaveLength(1);
    expect(await takeUnnotified(db)).toHaveLength(0);

    await resolveError(db, { id: "staff1", roles: ["staff"] }, open[0]!.id);
    expect(await openErrors(db)).toHaveLength(0);
    await recordError(db, { error: new Error("Booking 5 not found"), path: "/bookings/5", kind: "render" });
    open = await openErrors(db);
    expect(open[0]).toMatchObject({ count: 3 });
  });
});
