import "server-only";
// Tells the host their rent arrived, once (used by the return page, webhook and daily sweep).
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { listings, users } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { siteConfig } from "@/lib/site";
import { emailSender } from "@/modules/email/server";
import { rentPaidEmail } from "@/modules/email/templates";
import type { Booking } from "./bookings";

export async function notifyRentPaid(b: Pick<Booking, "id" | "hostId" | "listingId">, amountCents: number) {
  const send = emailSender("Rent email not sent");
  if (!send) return;
  const db = getDb();
  const [host] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, b.hostId));
  const [l] = await db.select({ title: listings.title }).from(listings).where(eq(listings.id, b.listingId));
  if (!host) return;
  const url = new URL(`/bookings/${b.id}`, siteConfig().url).toString();
  await send(rentPaidEmail(host.email, host.name.split(" ")[0] ?? host.name, l?.title ?? "your room", formatAud(amountCents), url)).catch(() => console.error("Rent email not sent"));
}
