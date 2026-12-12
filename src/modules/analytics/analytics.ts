// Privacy-friendly analytics (D-066). See the page_views table for what is kept and why.
// Everything here is first-party: no cookies, no outside script, nothing tied to an account.
import { createHmac } from "node:crypto";
import { and, count, gte, lt, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { pageViews } from "@/db/schema";

/** Per visitor per day. More than this is a bot or a stuck tab, so the rest are ignored. */
export const DAILY_VIEW_CAP = 300;
export const KEEP_DAYS = 400;

const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27,}|[A-Za-z0-9_-]{20,}|AC-\d+)$/i;
// Pages whose next segment is a private token or a person: never keep it, even if short.
const TOKEN_PARENTS = new Set(["pay", "references", "reset-password", "verify"]);
// Signed-in staff pages aren't the product's audience.
const SKIP_PREFIXES = ["/admin", "/api", "/_next"];

/** The page with ids and tokens blanked, so no view points at a person or booking. */
export function normalisePath(raw: string): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return null;
  const path = raw.split(/[?#]/)[0]!;
  if (SKIP_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  const parts = path.split("/").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i]!;
    if (i > 0 && TOKEN_PARENTS.has(parts[i - 1]!)) out.push("[token]");
    else out.push(ID_SEGMENT.test(seg) ? "[id]" : seg.toLowerCase().slice(0, 40));
  }
  const result = `/${out.join("/")}`;
  return result.length <= 200 ? result : result.slice(0, 200);
}

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http|java\//i;
export const isBot = (ua: string | null) => !ua || ua.length < 20 || BOT.test(ua);

export function deviceOf(ua: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "desktop";
}

/** Only the referring site's host name, and nothing when it's our own site. */
export function referrerHost(ref: string | null | undefined, ownHost: string): string | null {
  if (!ref) return null;
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || host === ownHost.replace(/^www\./, "")) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

/** A campaign tag like ?utm_source=facebook or ?ref=csu-flyer, cleaned to a short label. */
export function sourceTag(raw: string | null | undefined): string | null {
  const v = (raw ?? "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60);
  return v || null;
}

/** A code that is the same for one browser on one day, and can't be turned back into the IP. */
export function visitorCode(secret: string, day: string, ip: string, ua: string): string {
  return createHmac("sha256", secret).update(`${day}|${ip}|${ua}`).digest("hex").slice(0, 16);
}

export function sydneyDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
}

export type ViewInput = { path: string; referrer?: string | null; source?: string | null; lang?: string | null };
export type ViewContext = { ip: string | null; userAgent: string | null; ownHost: string; secret: string; optOut: boolean; now?: Date };

/** Records one page view, or quietly does nothing when it shouldn't be counted. */
export async function recordView(db: Database, input: ViewInput, ctx: ViewContext): Promise<boolean> {
  if (ctx.optOut || !ctx.ip || isBot(ctx.userAgent)) return false;
  const path = normalisePath(input.path);
  if (!path) return false;
  const day = sydneyDay(ctx.now);
  const visitor = visitorCode(ctx.secret, day, ctx.ip, ctx.userAgent!);
  const [seen] = await db
    .select({ n: count() })
    .from(pageViews)
    .where(and(sql`${pageViews.day} = ${day}`, sql`${pageViews.visitor} = ${visitor}`));
  if ((seen?.n ?? 0) >= DAILY_VIEW_CAP) return false;
  const lang = input.lang && /^[a-z]{2}(-[a-z]{2,4})?$/i.test(input.lang) ? input.lang.toLowerCase() : null;
  await db.insert(pageViews).values({
    day,
    visitor,
    path,
    referrer: referrerHost(input.referrer, ctx.ownHost),
    source: sourceTag(input.source),
    device: deviceOf(ctx.userAgent!),
    lang,
  });
  return true;
}

export async function pruneViews(db: Database, now = new Date()) {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const gone = await db.delete(pageViews).where(lt(pageViews.at, cutoff)).returning({ id: pageViews.id });
  return gone.length;
}

export type FunnelStep = { label: string; count: number; note: string };
export type Report = {
  days: number;
  daily: { day: string; visits: number; views: number }[];
  visits: number;
  views: number;
  topPages: { path: string; visits: number }[];
  referrers: { name: string; visits: number }[];
  devices: { device: string; visits: number }[];
  studentFunnel: FunnelStep[];
  hostFunnel: FunnelStep[];
};

const n = (v: unknown) => Number(v ?? 0);

/** The analytics page: visits, pages, where people came from, and where they drop off. */
export async function report(db: Database, days: number, now = new Date()): Promise<Report> {
  const to = sydneyDay(now);
  const from = sydneyDay(new Date(now.getTime() - (days - 1) * 86_400_000));
  const inRange = and(gte(pageViews.day, from), sql`${pageViews.day} <= ${to}`);
  // A "visit" is one visitor code on one day (codes reset daily by design).
  const visitsOn = (where: ReturnType<typeof sql>) =>
    db.execute<{ n: number }>(sql`select count(distinct (day, visitor))::int as n from page_views where day between ${from} and ${to} and ${where}`).then((r) => n([...r][0]?.n));

  const [daily, top, refs, devices, totals] = await Promise.all([
    db.execute<{ day: string; visits: number; views: number }>(sql`
      with d as (select to_char(g, 'YYYY-MM-DD') as day from generate_series(${from}::date, ${to}::date, interval '1 day') g)
      select d.day, count(distinct v.visitor)::int as visits, count(v.id)::int as views
      from d left join page_views v on v.day = d.day::date group by d.day order by d.day`),
    db.execute<{ path: string; visits: number }>(sql`
      select path, count(distinct (day, visitor))::int as visits from page_views where day between ${from} and ${to}
      group by path order by visits desc, path limit 15`),
    db.execute<{ name: string; visits: number }>(sql`
      select coalesce(source, referrer, 'Direct or unknown') as name, count(distinct (day, visitor))::int as visits
      from (select distinct on (day, visitor) day, visitor, source, referrer from page_views
            where day between ${from} and ${to} order by day, visitor, created_at) first_views
      group by 1 order by visits desc limit 10`),
    db.execute<{ device: string; visits: number }>(sql`
      select device, count(distinct (day, visitor))::int as visits from page_views where day between ${from} and ${to} group by device order by visits desc`),
    db.select({ views: count() }).from(pageViews).where(inRange),
  ]);

  const since = sql`(now() - make_interval(days => ${days}))`;
  const [visits, searched, roomViewed, hostPage, people] = await Promise.all([
    visitsOn(sql`true`),
    visitsOn(sql`path = '/rooms'`),
    visitsOn(sql`path = '/rooms/[id]'`),
    visitsOn(sql`path = '/hosts'`),
    db.execute<Record<string, number>>(sql`
      select
        (select count(*)::int from user_roles r join users u on u.id = r.user_id where r.role = 'student' and u.created_at >= ${since}) as student_signups,
        (select count(distinct student_id)::int from applications where created_at >= ${since}) as applicants,
        (select count(distinct student_id)::int from bookings where created_at >= ${since}) as booked,
        (select count(*)::int from user_roles r join users u on u.id = r.user_id where r.role = 'host' and u.created_at >= ${since}) as host_signups,
        (select count(*)::int from host_profiles where submitted_at >= ${since}) as host_submitted,
        (select count(distinct host_id)::int from listings where submitted_at >= ${since}) as host_rooms`),
  ]);
  const p = [...people][0] ?? {};

  return {
    days,
    daily: [...daily].map((r) => ({ day: r.day, visits: n(r.visits), views: n(r.views) })),
    visits,
    views: totals[0]?.views ?? 0,
    topPages: [...top].map((r) => ({ path: r.path, visits: n(r.visits) })),
    referrers: [...refs].map((r) => ({ name: r.name, visits: n(r.visits) })),
    devices: [...devices].map((r) => ({ device: r.device, visits: n(r.visits) })),
    studentFunnel: [
      { label: "Visited the site", count: visits, note: "Visits" },
      { label: "Searched for rooms", count: searched, note: "Visits that opened Find a Room" },
      { label: "Opened a room", count: roomViewed, note: "Visits that opened a room page" },
      { label: "Signed up as a student", count: n(p.student_signups), note: "New student accounts" },
      { label: "Applied for a room", count: n(p.applicants), note: "Students who sent an application" },
      { label: "Booked", count: n(p.booked), note: "Students with a new booking" },
    ],
    hostFunnel: [
      { label: "Read the hosting page", count: hostPage, note: "Visits that opened Become a Host" },
      { label: "Signed up as a host", count: n(p.host_signups), note: "New host accounts" },
      { label: "Sent their profile for checks", count: n(p.host_submitted), note: "Host profiles submitted" },
      { label: "Sent a room for review", count: n(p.host_rooms), note: "Hosts who submitted a room" },
    ],
  };
}
