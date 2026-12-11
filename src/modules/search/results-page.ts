// One page of room search results (D-040): featured rooms first, then the rest.
// Featured rooms come only from rooms that already match the filters, take at most
// FEATURED_SLOTS places on page 1, and are never repeated further down.
import type { Database } from "@/db/client";
import { featuredNow, pickFeatured } from "@/modules/featured/featured";
import { searchListings, type Filters, type SearchResult } from "./search";

export const PAGE_SIZE = 12;

export type PagedResults = {
  featured: (SearchResult & { featuredUntil: Date })[];
  results: SearchResult[];
  total: number;
  page: number;
  pages: number;
  /** 1-based position of the first and last organic result on this page. */
  from: number;
  to: number;
};

export function pageFrom(value: string | string[] | undefined): number {
  const v = Array.isArray(value) ? value[0] : value;
  return v && /^\d{1,4}$/.test(v) && Number(v) >= 1 ? Number(v) : 1;
}

export async function searchPage(
  db: Database,
  f: Filters,
  opts: Parameters<typeof searchListings>[2] & { page?: number; now?: Date } = {},
): Promise<PagedResults> {
  const now = opts.now ?? new Date();
  const all = await searchListings(db, f, { ...opts, limit: 500 });
  const featuredMap = await featuredNow(db, all.map((r) => r.listing.id), now);
  const featured = pickFeatured(all, featuredMap, Math.floor(now.getTime() / 86_400_000));
  const featuredIds = new Set(featured.map((r) => r.listing.id));
  const rest = all.filter((r) => !featuredIds.has(r.listing.id));
  const pages = Math.max(1, Math.ceil(rest.length / PAGE_SIZE));
  const page = Math.min(opts.page ?? 1, pages);
  const start = (page - 1) * PAGE_SIZE;
  const results = rest.slice(start, start + PAGE_SIZE);
  return {
    featured: page === 1 ? featured.map((r) => ({ ...r, featuredUntil: featuredMap.get(r.listing.id)! })) : [],
    results,
    total: all.length,
    page,
    pages,
    from: results.length ? start + 1 : 0,
    to: start + results.length,
  };
}
