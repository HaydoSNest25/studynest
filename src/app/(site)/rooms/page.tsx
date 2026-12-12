import type { Metadata } from "next";
import { AdSpot } from "@/components/ads/ad-spot";
import { CollapsibleSearch } from "@/components/rooms/collapsible-search";
import { RememberSearch } from "@/components/rooms/search-memory";
import { DateInput } from "@/components/date-input";
import Link from "next/link";
import { Suspense } from "react";
import { Container } from "@/components/ui";
import { RoomCard } from "@/components/rooms/room-card";
import { STAY_TYPE } from "@/components/rooms/labels";
import { ACCESS_OFFER, type AccessFeature } from "@/modules/access/labels";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { filtersFromProfile, liveTowns, parseFilters, type Filters } from "@/modules/search/search";
import { pageFrom, PAGE_SIZE, searchPage } from "@/modules/search/results-page";
import { Icon } from "@/components/app/icons";
import { Pagination } from "@/components/pagination";
import { AutoSubmitSelect } from "@/components/auto-submit";
import { MapConsent } from "@/components/maps/map-consent";
import { getStudentProfile, listCampuses } from "@/modules/students/profile";
import { getGender } from "@/modules/accounts/gender";
import { pinsFor } from "@/modules/maps/maps";
import { mapsBrowserKey } from "@/modules/maps/server";

export const metadata: Metadata = {
  title: "Find a Room · StudyNest",
  description: "Rooms in checked, welcoming homes near campuses and hospitals across Australia.",
};

const field = "block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2.5 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/30";
const barField = "block w-full border-0 bg-transparent px-0 py-1 text-base font-medium text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-500 focus:ring-0";
const chipBase = "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition";

export default function RoomsPage(props: PageProps<"/rooms">) {
  return (
    <>
      <section className="border-b border-zinc-200 bg-gradient-to-b from-brand-50 to-surface">
        <Container className="pb-6 pt-10">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Find a Room</h1>
          <p className="mt-2 max-w-2xl text-zinc-600">
            Rooms in homes our team has checked, and a police check for every host. Exact addresses are shared once a stay is agreed.
          </p>
        </Container>
      </section>
      <Suspense fallback={null}>
        <RememberSearch />
      </Suspense>
      <Container className="pb-12">
        <Suspense fallback={<div aria-busy className="mt-8 h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
          <Results {...props} />
        </Suspense>
      </Container>
    </>
  );
}

const TOGGLES = [
  ["bills", "Bills included"],
  ["furnished", "Furnished"],
  ["bathroom", "Own bathroom"],
  ["parking", "Parking"],
  ["pets", "Pets allowed"],
  ["smoking", "Smoking allowed"],
] as const;

function toQuery(f: Filters, extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  if (f.town) q.set("town", f.town);
  if (f.campus) q.set("campus", String(f.campus));
  if (f.maxPrice) q.set("maxPrice", String(f.maxPrice / 100));
  for (const t of f.type) q.append("type", t);
  for (const a of f.access ?? []) q.append("access", a);
  if (f.moveIn) q.set("moveIn", f.moveIn);
  if (f.weeks) q.set("weeks", String(f.weeks));
  for (const [k] of TOGGLES) if (f[k]) q.set(k, "1");
  if (f.sort) q.set("sort", f.sort);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

const roomsHref = (f: Filters, extra: Record<string, string> = {}) => {
  const q = toQuery(f, extra);
  return `/rooms${q ? `?${q}` : ""}`;
};

/** The filters currently applied, each with a link that removes just that one. */
function activeChips(f: Filters, campusName: string | null): { label: string; without: Filters }[] {
  const chips: { label: string; without: Filters }[] = [];
  if (f.town) chips.push({ label: f.town, without: { ...f, town: undefined } });
  if (f.campus && campusName) chips.push({ label: `Near ${campusName}`, without: { ...f, campus: undefined, sort: f.sort === "distance" ? undefined : f.sort } });
  if (f.maxPrice) chips.push({ label: `Up to $${f.maxPrice / 100} a week`, without: { ...f, maxPrice: undefined } });
  if (f.moveIn) chips.push({ label: `Move in ${f.moveIn}`, without: { ...f, moveIn: undefined } });
  if (f.weeks) chips.push({ label: `${f.weeks} weeks`, without: { ...f, weeks: undefined } });
  for (const t of f.type) chips.push({ label: STAY_TYPE[t], without: { ...f, type: f.type.filter((x) => x !== t) } });
  for (const a of f.access ?? []) chips.push({ label: ACCESS_OFFER[a], without: { ...f, access: (f.access ?? []).filter((x) => x !== a) } });
  for (const [k, label] of TOGGLES) if (f[k]) chips.push({ label, without: { ...f, [k]: undefined } });
  return chips;
}

async function Results({ searchParams }: PageProps<"/rooms">) {
  const params = await searchParams;
  const db = getDb();
  const user = await getCurrentUser();
  const isStudent = !!user?.roles.includes("student");
  const profile = isStudent ? await getStudentProfile(db, user!.id) : null;
  const mapView = params.view === "map";
  const searched = Object.keys(params).filter((k) => k !== "view" && k !== "page").length > 0;
  // A student's first visit opens on rooms that fit their profile.
  const filters = !searched && profile?.student ? filtersFromProfile(profile.student, profile.campus) : parseFilters(params);
  const [campusRows, towns] = await Promise.all([listCampuses(db), liveTowns(db)]);
  const campus = filters.campus ? campusRows.find((c) => c.id === filters.campus) ?? null : null;
  // Students only see homes whose household rule includes them (D-055).
  const viewerGender = isStudent ? (await getGender(db, user!.id)).gender : undefined;
  const found = await searchPage(db, filters, { student: profile?.student ?? null, campus, viewerId: isStudent ? user!.id : null, viewerGender, page: pageFrom(params.page) });
  const extra: Record<string, string> = mapView ? { view: "map" } : {};
  const back = roomsHref(filters, { ...extra, ...(found.page > 1 ? { page: String(found.page) } : {}) });
  const pins = pinsFor([...found.featured, ...found.results].map((r) => r.listing));
  const canMap = !!user && !!mapsBrowserKey();
  const chips = activeChips(filters, campus ? `${campus.institution} ${campus.name}` : null);
  const typeCount = filters.type.length > 0 && filters.type.length < Object.keys(STAY_TYPE).length ? filters.type.length : 0;
  const moreCount = typeCount + (filters.access?.length ?? 0) + (filters.campus ? 1 : 0);
  const sortValue = filters.sort ?? (profile?.student ? "match" : "newest");
  const searchParts = [
    { name: "town", label: "Where", value: filters.town ?? "", empty: "Any town" },
    { name: "moveIn", label: "Move in", value: filters.moveIn ? new Date(`${filters.moveIn}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "", empty: "Any date" },
    { name: "weeks", label: "Weeks", value: filters.weeks ? `${filters.weeks} weeks` : "", empty: "Any" },
    { name: "maxPrice", label: "Most a week ($)", value: filters.maxPrice ? `Up to $${filters.maxPrice / 100}` : "", empty: "Any price" },
  ];
  const searchKey = searchParts.map((p) => p.value).join("|");

  return (
    <div className="mt-6">
      <form id="search-form" method="get" action="/rooms" aria-label="Search filters">
        {mapView && <input type="hidden" name="view" value="map" />}
        {/* The main search bar, folded to one line once a search is set up */}
        {/* Keyed by the search, so a new search starts folded again only when it has something to show. */}
        <CollapsibleSearch key={searchKey} parts={searchParts} startFolded={searchKey.replace(/\|/g, "") !== ""}>
        <div className="grid gap-0 overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-md sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.7fr_0.9fr_auto] lg:rounded-full">
          <label className="block border-b border-zinc-200 px-5 py-3 lg:border-b-0 lg:border-r">
            <span className="block text-xs font-bold uppercase tracking-wide text-zinc-600">Where</span>
            <input name="town" list="towns" defaultValue={filters.town ?? ""} placeholder="Any town" autoComplete="address-level2" className={barField} />
            <datalist id="towns">{towns.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label className="block border-b border-zinc-200 px-5 py-3 sm:border-l lg:border-b-0 lg:border-l-0 lg:border-r">
            <span className="block text-xs font-bold uppercase tracking-wide text-zinc-600">Move in</span>
            <DateInput name="moveIn" defaultValue={filters.moveIn ?? ""} className={barField} />
          </label>
          <label className="block border-b border-zinc-200 px-5 py-3 lg:border-b-0 lg:border-r">
            <span className="block text-xs font-bold uppercase tracking-wide text-zinc-600">Weeks</span>
            <input type="number" name="weeks" min={1} max={104} defaultValue={filters.weeks ?? ""} placeholder="Any" className={barField} />
          </label>
          <label className="block border-b border-zinc-200 px-5 py-3 sm:border-l lg:border-b-0 lg:border-l-0">
            <span className="block text-xs font-bold uppercase tracking-wide text-zinc-600">Most a week ($)</span>
            <input name="maxPrice" inputMode="numeric" pattern="[0-9]*" defaultValue={filters.maxPrice ? String(filters.maxPrice / 100) : ""} placeholder="Any price" className={barField} />
          </label>
          <div className="flex items-center p-2 sm:col-span-2 lg:col-span-1">
            <button type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
              <Icon name="search" className="size-5" />Search
            </button>
          </div>
        </div>
        </CollapsibleSearch>

        {/* Quick filters: links that switch one thing on or off. */}
        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
          {TOGGLES.map(([k, label]) => {
            const on = !!filters[k];
            return (
              <Link
                key={k}
                href={roomsHref({ ...filters, [k]: on ? undefined : true }, extra)}
                className={`${chipBase} ${on ? "bg-brand-600 text-white ring-brand-600" : "bg-surface text-zinc-800 ring-zinc-300 hover:bg-zinc-50"}`}
              >
                {on && <Icon name="check" className="size-4" />}{label}{on && <span className="sr-only"> (on, select to turn off)</span>}
              </Link>
            );
          })}
          {/* Hidden copies so the bar's Search keeps quick filters that are on. */}
          {TOGGLES.map(([k]) => (filters[k] ? <input key={k} type="hidden" name={k} value="1" /> : null))}
          <details className="group relative">
            <summary className={`${chipBase} cursor-pointer list-none bg-surface text-brand-700 ring-brand-200 hover:bg-brand-50 group-open:bg-brand-50 [&::-webkit-details-marker]:hidden`}>
              <Icon name="sliders" className="size-4" />More filters
              {moreCount > 0 && <span className="ml-1 rounded-full bg-brand-600 px-2 text-xs text-white">{moreCount}<span className="sr-only"> in use</span></span>}
            </summary>
            <div className="absolute left-0 z-30 mt-2 w-[min(92vw,40rem)] rounded-2xl border border-zinc-200 bg-surface p-5 shadow-xl">
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="space-y-5">
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">Type of place</legend>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(STAY_TYPE) as (keyof typeof STAY_TYPE)[]).map((t) => (
                        <label key={t} className="cursor-pointer">
                          <input type="checkbox" name="type" value={t} defaultChecked={typeCount > 0 && filters.type.includes(t)} className="peer sr-only" />
                          <span className="inline-flex rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-zinc-300 peer-checked:bg-brand-600 peer-checked:text-white peer-checked:ring-brand-600 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-600">{STAY_TYPE[t]}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {campusRows.length > 0 && (
                    <label className="block">
                      <span className="mb-1 block text-sm font-semibold">Distance from campus</span>
                      <select name="campus" defaultValue={filters.campus ? String(filters.campus) : ""} className={field}>
                        <option value="">No campus</option>
                        {campusRows.map((c) => <option key={c.id} value={c.id}>{c.institution}, {c.name}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Access</legend>
                  {(Object.keys(ACCESS_OFFER) as AccessFeature[]).map((a) => (
                    <label key={a} className="flex items-start gap-2 py-1 text-sm">
                      <input type="checkbox" name="access" value={a} defaultChecked={filters.access?.includes(a)} className="mt-0.5 size-4 accent-brand-600" />
                      {ACCESS_OFFER[a]}
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="mt-5 flex items-center justify-end gap-3 border-t border-zinc-200 pt-4">
                <Link href="/rooms?sort=newest" className="rounded-full px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-100">Clear Filters</Link>
                <button type="submit" className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover">Show Rooms</button>
              </div>
            </div>
          </details>
        </div>
      </form>

      <section aria-labelledby="results-title" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
          <div>
            <h2 id="results-title" className="text-xl font-bold" aria-live="polite">
              {found.total === 0 ? "No rooms match yet" : `${found.total} room${found.total === 1 ? "" : "s"}`}
            </h2>
            {found.total > PAGE_SIZE && (
              <p className="text-sm text-zinc-600">Showing {found.from}–{found.to}{found.featured.length ? ` plus ${found.featured.length} featured` : ""}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              Sort by
              <AutoSubmitSelect form="search-form" name="sort" defaultValue={sortValue} className="rounded-full border border-zinc-300 bg-surface py-2 pl-3 pr-8 text-sm font-semibold">
                {profile?.student && <option value="match">Best match for you</option>}
                <option value="price">Price, lowest first</option>
                <option value="newest">Newest</option>
                {filters.campus && <option value="distance">Closest to campus</option>}
              </AutoSubmitSelect>
            </label>
            <div className="inline-flex rounded-full bg-zinc-100 p-1" role="group" aria-label="Show results as">
              <Link href={roomsHref(filters)} aria-current={!mapView ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${!mapView ? "bg-surface text-brand-800 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>List</Link>
              <Link href={roomsHref(filters, { view: "map" })} aria-current={mapView ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${mapView ? "bg-surface text-brand-800 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>Map</Link>
            </div>
          </div>
        </div>

        {chips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filters in use">
            {chips.map((c) => (
              <Link key={c.label} href={roomsHref(c.without, extra)} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-900 ring-1 ring-brand-200 hover:bg-brand-100">
                {c.label}<span aria-hidden className="text-base leading-none">×</span><span className="sr-only">: remove this filter</span>
              </Link>
            ))}
            <Link href="/rooms?sort=newest" className="text-sm font-semibold text-brand-700 underline">Clear all</Link>
          </div>
        )}

        {!searched && profile?.student && (
          <p className="mt-4 text-sm text-zinc-600">Showing rooms that fit your profile. Change the filters to see more.</p>
        )}
        {isStudent && !profile?.complete && (
          <p className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Link href="/student" className="font-semibold underline">Finish your profile</Link> to see how well each room matches you.
          </p>
        )}
        {!user && (
          <p className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Link href="/sign-up" className="font-semibold underline">Create a free student account</Link> to see your match with each room, save rooms and ask hosts questions.
          </p>
        )}

        {mapView && (
          <div className="mt-6">
            {!user ? (
              <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900"><Link href="/sign-in" className="font-semibold underline">Sign in</Link> to see rooms on a map.</p>
            ) : !canMap ? (
              <p className="rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-700">The map isn&apos;t switched on yet.</p>
            ) : pins ? (
              <MapConsent>
                <iframe src={`/maps/rooms?p=${encodeURIComponent(pins)}`} title="Map of rooms with weekly prices" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="h-[60vh] min-h-80 w-full rounded-2xl border-0 bg-zinc-100" />
                <p className="mt-2 text-sm text-zinc-600">Pins show each room&apos;s approximate area and weekly price, not the exact address. Select a pin to open the room.</p>
              </MapConsent>
            ) : (
              <p className="rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-700">None of these rooms are on the map yet.</p>
            )}
          </div>
        )}

        {found.featured.length > 0 && (
          <section aria-labelledby="featured-title" className="mt-6 rounded-3xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="featured-title" className="flex items-center gap-1.5 font-bold text-amber-950"><Icon name="star" className="size-5" />Featured Rooms</h3>
              <p className="text-sm text-amber-950">Hosts pay to show these first. They match your search, but being featured isn&apos;t a recommendation from StudyNest.</p>
            </div>
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {found.featured.map((r) => <RoomCard key={r.listing.id} r={r} canSave={isStudent} back={back} featuredUntil={r.featuredUntil} />)}
            </ul>
          </section>
        )}

        {found.total === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-zinc-300 bg-surface p-10 text-center">
            <Icon name="search" className="mx-auto size-8 text-zinc-400" />
            <p className="mt-3 font-semibold text-zinc-900">Nothing fits those filters right now.</p>
            <p className="mt-1 text-sm text-zinc-600">
              We&apos;re signing up hosts across Australia. Try fewer filters{towns.length ? `, or look in ${towns.slice(0, 3).join(", ")}` : ""}.
            </p>
            {chips.length > 0 && <Link href="/rooms?sort=newest" className="mt-4 inline-flex rounded-full px-5 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Clear All Filters</Link>}
          </div>
        ) : (
          found.results.length > 0 && (
            <>
              <ul className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {found.results.slice(0, 6).map((r) => <RoomCard key={r.listing.id} r={r} canSave={isStudent} back={back} />)}
              </ul>
              <Suspense fallback={null}>
                <AdSpot slot="search" className="mt-6" />
              </Suspense>
              {found.results.length > 6 && (
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {found.results.slice(6).map((r) => <RoomCard key={r.listing.id} r={r} canSave={isStudent} back={back} />)}
                </ul>
              )}
            </>
          )
        )}
        <Pagination page={found.page} pages={found.pages} href={(p) => roomsHref(filters, { ...extra, ...(p > 1 ? { page: String(p) } : {}) })} label="Search result pages" />
      </section>
    </div>
  );
}
