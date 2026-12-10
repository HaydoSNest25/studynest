// Staff quick search (admin redesign): one box that finds people by account
// number, name or email, bookings by reference (SN-BK-00012), receipts and
// invoices by document number (SN-000123), and rooms by title or town.
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { bookings, ledgerEntries, listings, userRoles, users } from "@/db/schema";
import { normaliseAccountNumber } from "@/modules/accounts/accounts";
import { bookingRef } from "@/modules/bookings/bookings";

const LIMIT = 8;
const like = (q: string) => `%${q.replace(/[%_\\]/g, "\\$&")}%`;

export type SearchResults = {
  people: { id: string; name: string; email: string; accountNumber: string; roles: string[] }[];
  bookings: { id: number; ref: string; title: string | null; status: string }[];
  documents: { id: number; documentNumber: string; description: string; amountCents: number }[];
  rooms: { id: number; title: string | null; town: string | null; status: string }[];
};

export const EMPTY_RESULTS: SearchResults = { people: [], bookings: [], documents: [], rooms: [] };

/** Reads what kind of thing the text names, so an exact reference goes straight to its record. */
export function readQuery(input: string): { text: string; account: string | null; bookingId: number | null; document: string | null } {
  const text = input.trim().slice(0, 100);
  const booking = /^SN-BK-?0*(\d{1,9})$/i.exec(text);
  const doc = /^SN-?(\d{6,})$/i.exec(text);
  return {
    text,
    account: normaliseAccountNumber(text),
    bookingId: booking ? Number(booking[1]) : null,
    document: doc ? `SN-${doc[1]}` : null,
  };
}

export async function adminSearch(db: Database, input: string): Promise<SearchResults> {
  const q = readQuery(input);
  if (q.text.length < 2) return EMPTY_RESULTS;
  const pattern = like(q.text);

  const [people, bookingRows, documents, rooms] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, accountNumber: users.accountNumber })
      .from(users)
      .where(q.account ? eq(users.accountNumber, q.account) : or(ilike(users.name, pattern), ilike(users.email, pattern)))
      .orderBy(desc(users.createdAt))
      .limit(LIMIT),
    q.bookingId
      ? db
          .select({ id: bookings.id, title: listings.title, status: bookings.status })
          .from(bookings)
          .innerJoin(listings, eq(listings.id, bookings.listingId))
          .where(eq(bookings.id, q.bookingId))
      : Promise.resolve([]),
    q.document
      ? db
          .select({ id: ledgerEntries.id, documentNumber: ledgerEntries.documentNumber, description: ledgerEntries.description, amountCents: ledgerEntries.amountCents })
          .from(ledgerEntries)
          .where(eq(ledgerEntries.documentNumber, q.document))
      : Promise.resolve([]),
    q.account || q.bookingId || q.document
      ? Promise.resolve([])
      : db
          .select({ id: listings.id, title: listings.title, town: listings.town, status: listings.status })
          .from(listings)
          .where(and(sql`${listings.status} <> 'archived'`, or(ilike(listings.title, pattern), ilike(listings.town, pattern), ilike(listings.suburb, pattern))))
          .orderBy(desc(listings.updatedAt))
          .limit(LIMIT),
  ]);

  const roleRows = people.length ? await db.select().from(userRoles).where(inArray(userRoles.userId, people.map((p) => p.id))) : [];
  return {
    people: people.map((p) => ({ ...p, roles: roleRows.filter((r) => r.userId === p.id).map((r) => r.role) })),
    bookings: bookingRows.map((b) => ({ ...b, ref: bookingRef(b.id) })),
    documents,
    rooms,
  };
}

export type SearchLink = { kind: "Person" | "Booking" | "Receipt" | "Room"; href: string; label: string; detail: string };

/** One flat list of places to go, in the order staff most often want them. */
export function resultLinks(r: SearchResults, formatAmount: (cents: number) => string): SearchLink[] {
  return [
    ...r.people.map((p) => ({
      kind: "Person" as const,
      href: p.roles.includes("host") ? `/admin/hosts/${encodeURIComponent(p.id)}` : p.roles.includes("student") ? `/admin/students/${encodeURIComponent(p.id)}` : `/admin/users?q=${p.accountNumber}`,
      label: p.name,
      detail: [p.accountNumber, p.email, p.roles.join(", ")].filter(Boolean).join(" · "),
    })),
    ...r.bookings.map((b) => ({ kind: "Booking" as const, href: `/bookings/${b.id}`, label: b.ref, detail: [b.title ?? "Untitled room", b.status.replace("_", " ")].join(" · ") })),
    ...r.documents.map((d) => ({ kind: "Receipt" as const, href: `/host/payments/documents/${d.id}`, label: d.documentNumber, detail: `${d.description} · ${formatAmount(d.amountCents)}` })),
    ...r.rooms.map((l) => ({ kind: "Room" as const, href: `/admin/listings/${l.id}`, label: l.title ?? "Untitled room", detail: [l.town, l.status.replace("_", " ")].filter(Boolean).join(" · ") })),
  ];
}
