import { identityClient } from "@/modules/identity/server";
import { HOST_KIND_SHORT } from "@/app/host/labels";
import type { Metadata } from "next";
import { shortStayRule } from "@/lib/state-rules";
import Link from "next/link";
import { PhotoGallery } from "@/components/rooms/photo-gallery";
import { PriceCheckPanel } from "@/components/rooms/price-check";
import { priceCheck, pricePool } from "@/modules/pricing/price-check";
import { houseRuleLines } from "@/modules/listings/house-rules";
import { getGender, householdBlocker, HOUSEHOLD_LABEL } from "@/modules/accounts/gender";
import { TravelPanel } from "@/components/rooms/travel-panel";
import { BackToResults } from "@/components/rooms/search-memory";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/app/icons";
import { ComposeForm } from "@/components/messages/compose-form";
import { AreaMap } from "@/components/maps/area-map";
import { aud, BATHROOM, FURNISHING, KITCHEN, PARKING, shortDate, STAY_TYPE } from "@/components/rooms/labels";
import { SaveButton } from "@/components/rooms/room-card";
import { ACCESS_OFFER } from "@/modules/access/labels";
import { Container } from "@/components/ui";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { mapsBrowserKey } from "@/modules/maps/server";
import { campusDistanceKm, getLiveListing, listSaved, matchListing } from "@/modules/search/search";
import { reviewsForListing } from "@/modules/stays/stays";
import { AspectBars } from "@/components/rating-input";
import { getStudentProfile } from "@/modules/students/profile";
import { applyBlockers, openApplicationFor, STATUS_LABEL } from "@/modules/applications/applications";
import { ApplyForm } from "@/components/rooms/apply-form";
import { ReportForm } from "@/components/rooms/report-form";
import { askHost } from "../../../student/messages/actions";

export const metadata: Metadata = { title: "Room · StudyNest" };

export default function RoomPage(props: PageProps<"/rooms/[id]">) {
  return (
    <Container className="py-8">
      <BackToResults />
      <Suspense fallback={<div aria-busy className="mt-6 h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Room {...props} />
      </Suspense>
    </Container>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="font-medium text-zinc-900">{children}</dd>
    </div>
  );
}

async function Room({ params, searchParams }: PageProps<"/rooms/[id]">) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const db = getDb();
  const room = await getLiveListing(db, id);
  if (!room) notFound();
  const user = await getCurrentUser();
  const isStudent = !!user?.roles.includes("student");
  const [profile, saved, blockers, applied]: [Awaited<ReturnType<typeof getStudentProfile>> | null, number[], { text: string; href: string }[], Awaited<ReturnType<typeof openApplicationFor>>] = isStudent
    ? await Promise.all([getStudentProfile(db, user!.id), listSaved(db, user!.id), applyBlockers(db, user!.id, new Date(), { photoId: identityClient() !== null }), openApplicationFor(db, user!.id, id)])
    : [null, [], [], null];
  const l = room.listing;
  const [reviews, pool] = await Promise.all([reviewsForListing(db, l.id), pricePool(db)]);
  const price = priceCheck(l, pool);
  const rules = room.household !== "anyone" ? [HOUSEHOLD_LABEL[room.household], ...houseRuleLines(l)] : houseRuleLines(l);
  const householdNo = isStudent ? householdBlocker(room.household, (await getGender(db, user!.id)).gender) : null;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const distance = profile?.campus ? campusDistanceKm(l, profile.campus) : null;
  const match = matchListing(profile?.student ?? null, l, distance);
  const title = l.title ?? "Room";
  const yesNo = (v: boolean | null) => (v == null ? "Ask the host" : v ? "Yes" : "No");

  return (
    <article className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-zinc-600">
            <Icon name="pin" className="size-4" />
            {[l.suburb, l.town].filter(Boolean).join(", ")}
            {l.accommodationType ? ` · ${STAY_TYPE[l.accommodationType]}` : ""}
          </p>
        </div>
        {isStudent && <SaveButton listingId={l.id} saved={saved.includes(l.id)} back={`/rooms/${l.id}`} title={title} />}
      </div>

      {room.photos.length > 0 ? (
        <PhotoGallery photos={room.photos.map((p) => ({ id: p.id, width: p.width, height: p.height }))} />
      ) : (
        <p className="mt-6 rounded-xl bg-zinc-100 p-6 text-center text-zinc-600">No photos yet.</p>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-8">
          <section aria-labelledby="price-title" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
            <h2 id="price-title" className="sr-only">Price and dates</h2>
            <p className="text-3xl font-bold">
              {l.weeklyPriceCents ? aud(l.weeklyPriceCents) : "Price on request"}
              <span className="text-base font-normal text-zinc-600"> a week{l.billsIncluded ? ", bills included" : ", bills extra"}</span>
            </p>
            {l.otherCharges && <p className="mt-1 text-sm text-zinc-600">Other costs: {l.otherCharges}</p>}
            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
              <Fact label="Available from">{l.availableFrom ? shortDate(l.availableFrom) : "Now"}</Fact>
              <Fact label="Available until">{l.availableTo ? shortDate(l.availableTo) : "Open-ended"}</Fact>
              <Fact label="Length of stay">
                {l.minWeeks && l.maxWeeks ? `${l.minWeeks} to ${l.maxWeeks} weeks` : l.minWeeks ? `${l.minWeeks}+ weeks` : l.maxWeeks ? `Up to ${l.maxWeeks} weeks` : "Flexible"}
              </Fact>
            </dl>
          </section>

          <PriceCheckPanel check={price} price={l.weeklyPriceCents} type={l.accommodationType ? STAY_TYPE[l.accommodationType] : "Room"} />

          {l.description && (
            <section aria-labelledby="about-title">
              <h2 id="about-title" className="mb-2 text-xl font-semibold">About this place</h2>
              <p className="whitespace-pre-wrap leading-relaxed text-zinc-700">{l.description}</p>
            </section>
          )}

          <section aria-labelledby="details-title">
            <h2 id="details-title" className="mb-3 text-xl font-semibold">The details</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Furnishing">{l.furnishing ? FURNISHING[l.furnishing] : "Ask the host"}</Fact>
              <Fact label="Bathroom">{l.bathroom ? BATHROOM[l.bathroom] : "Ask the host"}</Fact>
              <Fact label="Kitchen">{l.kitchen ? KITCHEN[l.kitchen] : "Ask the host"}</Fact>
              <Fact label="Parking">{l.parking ? PARKING[l.parking] : "Ask the host"}</Fact>
              <Fact label="Laundry">{yesNo(l.laundry)}</Fact>
              <Fact label="Internet">{yesNo(l.internet)}</Fact>
              <Fact label="Pets allowed">{yesNo(l.petsAllowed)}</Fact>
              <Fact label="Smoking allowed">{yesNo(l.smokingAllowed)}</Fact>
            </dl>
          </section>

          {rules.length > 0 && (
            <section aria-labelledby="rules-title">
              <h2 id="rules-title" className="mb-2 text-xl font-semibold">House rules</h2>
              <ul className="space-y-1.5 text-zinc-700">
                {rules.map((r) => <li key={r} className="flex gap-2 whitespace-pre-wrap"><Icon name="check" className="mt-1 size-4 shrink-0 text-brand-700" />{r}</li>)}
              </ul>
              <p className="mt-2 text-sm text-zinc-600">These rules go into the agreement you both sign.</p>
            </section>
          )}
          {(l.accessibility || l.accessFeatures?.length) && (
            <section aria-labelledby="access-title">
              <h2 id="access-title" className="mb-2 text-xl font-semibold">Accessibility</h2>
              {l.accessFeatures?.length ? (
                <ul className="mb-2 space-y-1 text-zinc-700">
                  {l.accessFeatures.map((a) => <li key={a} className="flex gap-1.5"><Icon name="check" className="mt-1 size-4 shrink-0 text-brand-700" />{ACCESS_OFFER[a]}</li>)}
                </ul>
              ) : null}
              {l.accessibility && <p className="whitespace-pre-wrap text-zinc-700">{l.accessibility}</p>}
            </section>
          )}
          {l.straNumber && (
            <p className="text-sm text-zinc-600">{shortStayRule(l.postcode)?.label ?? "Short-stay registration"}: <span className="font-medium text-zinc-800">{l.straNumber}</span>. Short stays (13 weeks or less) are paid in full up front.</p>
          )}
          {l.nearby && (
            <section aria-labelledby="nearby-title">
              <h2 id="nearby-title" className="mb-2 text-xl font-semibold">Nearby</h2>
              <p className="whitespace-pre-wrap text-zinc-700">{l.nearby}</p>
            </section>
          )}

          <section aria-labelledby="reviews-title">
            <h2 id="reviews-title" className="mb-2 text-xl font-semibold">
              Reviews from students{reviews.count > 0 ? ` · ${reviews.average} out of 5 (${reviews.count})` : ""}
            </h2>
            {reviews.count === 0 ? (
              <p className="text-zinc-600">No reviews yet. Students can review a room after their stay.</p>
            ) : (
              <>
              {reviews.aspects.length > 0 && <div className="mb-4 rounded-lg p-4 ring-1 ring-zinc-200"><AspectBars aspects={reviews.aspects} /></div>}
              <ul className="space-y-3">
                {reviews.rows.map((r) => (
                  <li key={r.id} className="rounded-lg bg-zinc-50 p-4 ring-1 ring-zinc-200">
                    <p className="text-sm text-zinc-600">{r.name ?? "A student"} · {new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "Australia/Sydney" }).format(r.at)} · {r.rating} out of 5</p>
                    <p className="mt-1 whitespace-pre-wrap text-zinc-800">{r.body}</p>
                  </li>
                ))}
              </ul>
              </>
            )}
          </section>

          <section aria-labelledby="map-title">
            <h2 id="map-title" className="mb-2 text-xl font-semibold">Where it is</h2>
            {room.area && user && mapsBrowserKey() ? (
              <AreaMap area={room.area} label={`Approximate area of ${title}`} />
            ) : (
              <p className="text-zinc-600">
                In {[l.suburb, l.town].filter(Boolean).join(", ")}.{" "}
                {!user && room.area && <><Link href="/sign-in" className="text-brand-700 underline">Sign in</Link> to see the area on a map. </>}
              </p>
            )}
            <p className="mt-2 text-sm text-zinc-500">The circle shows the general area. The exact address is shared once a stay is agreed.</p>
          </section>
          <TravelPanel
            room={{ id: l.id, point: l.latitude != null && l.longitude != null ? { lat: l.latitude, lng: l.longitude } : null, place: [l.suburb, l.town].filter(Boolean).join(", ") }}
            defaultCampusId={profile?.campus?.id ?? null}
            to={one(sp.to)}
            addr={one(sp.addr)}
            viewerId={isStudent ? user!.id : null}
          />
        </div>

        <aside className="space-y-6">
          {match && (
            <section aria-labelledby="match-title" className="rounded-2xl border border-brand-200 bg-brand-50 p-5">
              <h2 id="match-title" className="text-lg font-semibold text-brand-900">{match.score}% match for you</h2>
              {match.good.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-brand-900">
                  {match.good.map((g) => <li key={g} className="flex gap-1.5"><Icon name="check" className="mt-0.5 size-4 shrink-0" />{g}</li>)}
                </ul>
              )}
              {match.check.length > 0 && (
                <>
                  <p className="mt-3 text-sm font-semibold text-amber-900">Worth checking</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">{match.check.map((c) => <li key={c}>{c}</li>)}</ul>
                </>
              )}
              <p className="mt-3 text-xs text-brand-900/80">Based on your profile: budget, dates, stay length, type of place, must-haves and distance to campus.</p>
            </section>
          )}

          <section aria-labelledby="host-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
            <h2 id="host-title" className="sr-only">Your host</h2>
            <div className="flex items-center gap-3">
              {room.host.hasPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/host-photos/${encodeURIComponent(room.host.id)}`} alt="" className="size-14 rounded-full object-cover" />
              ) : (
                <span className="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Icon name="user" /></span>
              )}
              <div>
                <p className="font-semibold">
                  Hosted by {room.host.firstName ?? "a StudyNest host"}
                  {room.host.pronouns && <span className="ml-1.5 text-sm font-normal text-zinc-600">({room.host.pronouns})</span>}
                </p>
                {room.host.kind !== "private_host" && <p className="text-sm font-medium text-brand-700">{HOST_KIND_SHORT[room.host.kind]}</p>}
                {room.host.since && <p className="text-sm text-zinc-500">Host since {new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "Australia/Sydney" }).format(room.host.since)}</p>}
              </div>
            </div>
            <ul className="mt-4 space-y-1.5 text-sm">
              {room.host.idChecked && <li className="flex gap-1.5"><Icon name="id" className="size-4 text-brand-700" />Photo ID checked</li>}
              <li className="flex gap-1.5"><Icon name="shield" className="size-4 text-brand-700" />Host police-checked</li>
              {room.host.rightToHostChecked && <li className="flex gap-1.5"><Icon name="key" className="size-4 text-brand-700" />Right to host checked by our team</li>}
            </ul>
            {room.host.about && <p className="mt-4 whitespace-pre-wrap text-sm text-zinc-700">{room.host.about}</p>}
          </section>

          {isStudent && (
            <section aria-labelledby="apply-title" className="rounded-2xl border border-brand-200 bg-surface p-5 shadow-sm">
              <h2 id="apply-title" className="mb-2 text-lg font-semibold">Apply for this room</h2>
              {applied ? (
                <p className="text-sm text-zinc-700">
                  You&apos;ve applied: {STATUS_LABEL[applied.status].toLowerCase()}.{" "}
                  <Link href="/student/applications" className="font-medium text-brand-700 underline">See your applications</Link>
                </p>
              ) : householdNo ? (
                <p className="text-sm text-zinc-700">{householdNo}{" "}
                  <Link href="/account/gender" className="font-medium text-brand-700 underline">Gender and pronouns</Link>
                </p>
              ) : blockers.length ? (
                <>
                  <p className="mb-2 text-sm text-zinc-700">Before you can apply:</p>
                  <ul className="space-y-1 text-sm">
                    {blockers.map((b) => <li key={b.href}><Link href={b.href} className="font-medium text-brand-700 underline">{b.text}</Link></li>)}
                  </ul>
                </>
              ) : (
                <ApplyForm listingId={l.id} moveIn={profile?.student?.moveInFrom ?? ""} weeks={profile?.student?.stayWeeks ? String(profile.student.stayWeeks) : ""} />
              )}
            </section>
          )}

          <section aria-labelledby="ask-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
            <h2 id="ask-title" className="mb-2 text-lg font-semibold">Ask the host a question</h2>
            {isStudent ? (
              <ComposeForm
                action={askHost}
                hidden={{ listingId: String(l.id) }}
                submitLabel="Send question"
                note="Keep it on StudyNest: phone numbers and emails are hidden until a stay is agreed."
              />
            ) : user ? (
              <p className="text-sm text-zinc-600">Questions to hosts are for student accounts.</p>
            ) : (
              <p className="text-sm text-zinc-600">
                <Link href="/sign-up" className="font-semibold text-brand-700 underline">Create a free student account</Link> or{" "}
                <Link href="/sign-in" className="text-brand-700 underline">sign in</Link> to ask a question.
              </p>
            )}
          </section>
          {user && user.id !== l.hostId && (
            <div className="px-1"><ReportForm listingId={l.id} /></div>
          )}
        </aside>
      </div>
    </article>
  );
}
