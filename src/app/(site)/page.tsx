import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdSpot } from "@/components/ads/ad-spot";
import { COMPANY, SOCIAL } from "@/lib/company";
import { INTEREST_HREF, isPublicLaunch } from "@/lib/public-site";
import { PHOTOS } from "@/lib/photos";
import { Icon, type IconName } from "@/components/app/icons";
import { PhotoCredits, StockPhoto } from "@/components/stock-photo";
import { ButtonLink, CheckList, Container, Eyebrow, Heading, Lead, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "StudyNest | Search. Match. Move In. Student Rooms Across Australia",
  description:
    "StudyNest connects students, apprentices and trainees with checked hosts across Australia: search rooms near any campus, get matched and move in, with agreements signed and rent paid securely online. Launching 2027.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "StudyNest | Search. Match. Move In.",
    description: "Rooms in checked homes near Australian campuses, TAFEs and placements.",
    images: [{ url: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&q=75&w=1200&h=630", width: 1200, height: 630, alt: PHOTOS.studentsLaughing.alt }],
  },
};

const organisation = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "StudyNest",
  description: "Student accommodation marketplace across Australia. Search. Match. Move In.",
  slogan: "Search. Match. Move In.",
  areaServed: "Australia",
  legalName: COMPANY.legalName,
  sameAs: SOCIAL.map((x) => x.url),
};

const TRUST: { icon: IconName; title: string; body: string }[] = [
  { icon: "id", title: "Hosts ID-Checked", body: "Every host proves who they are with photo ID and a selfie through Stripe Identity." },
  { icon: "shield", title: "Police Check for Every Host", body: "A clear national police check is needed before any room goes live." },
  { icon: "file", title: "Agreements Signed Online", body: "Plain-English agreements you both sign in the app, with a copy for each of you." },
  { icon: "wallet", title: "Rent Paid Securely", body: "Card payments through Stripe, straight to your host. Receipts are kept for you." },
];

const FOR = ["University", "TAFE", "Apprentices", "Trainees", "Placements", "International students"];

export default function Home() {
  const photos = [PHOTOS.studentsLaughing, PHOTOS.lectureBreak, PHOTOS.friendsCafe, PHOTOS.hostWelcome, PHOTOS.studyBedroom];
  // Before launch (D-079) there's no room search or sign-up on the public site: people register interest instead.
  const prelaunch = isPublicLaunch();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organisation) }} />

      {/* Hero: a real search box and a warm photo collage */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-surface to-surface">
        <div aria-hidden className="pointer-events-none absolute -left-32 top-10 size-96 rounded-full bg-amber-200/40 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-brand-200/50 blur-3xl" />
        <Container className="relative grid grid-cols-1 items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr]">
          <div className="min-w-0">
            <Eyebrow>Search. Match. Move In.</Eyebrow>
            <Heading level={1}>
              A Room Near Campus, in a Home That{" "}
              <span className="bg-gradient-to-r from-brand-600 to-brand-800 bg-clip-text text-transparent">Gets You</span>.
            </Heading>
            <Lead className="mt-6">
              StudyNest matches students, apprentices and trainees with checked hosts near campuses, TAFEs and placements across Australia. Launching 2027.
            </Lead>
            {prelaunch ? (
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href={INTEREST_HREF}>Register Your Interest</ButtonLink>
                <ButtonLink href="/how-it-works" variant="secondary">How It Works</ButtonLink>
              </div>
            ) : (
              <form action="/rooms" method="get" role="search" aria-label="Find a room" className="mt-8 flex max-w-xl items-center gap-2 rounded-full border border-zinc-200 bg-surface p-2 shadow-lg shadow-brand-900/5">
                <Icon name="pin" className="ml-3 size-5 shrink-0 text-brand-700" />
                <label htmlFor="hero-town" className="sr-only">Town or suburb</label>
                <input id="hero-town" name="town" placeholder="Where are you studying?" autoComplete="address-level2" className="min-w-0 flex-1 border-0 bg-transparent px-1 py-2 text-base outline-none placeholder:text-zinc-500" />
                <button type="submit" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-brand-600 px-4 py-3 font-semibold text-white transition hover:bg-brand-hover sm:px-5">
                  <Icon name="search" className="size-5" /><span className="sr-only sm:not-sr-only">Search</span>
                </button>
              </form>
            )}
            <p className="mt-4 text-sm text-zinc-600">
              Have a spare room? <Link href="/hosts" className="font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800">Become a host</Link>
            </p>
            <ul className="mt-8 flex flex-wrap gap-2" aria-label="Who StudyNest is for">
              {FOR.map((f) => (
                <li key={f} className="rounded-full bg-surface px-3 py-1 text-sm font-medium text-zinc-700 ring-1 ring-zinc-200">{f}</li>
              ))}
            </ul>
          </div>

          <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] shadow-2xl shadow-brand-900/20 ring-1 ring-black/5 lg:rotate-1">
              <StockPhoto photo={PHOTOS.studentsLaughing} sizes="(min-width: 1024px) 560px, 90vw" priority className="h-full w-full" />
            </div>
            <div className="absolute -bottom-8 -left-4 hidden w-44 overflow-hidden rounded-2xl border-4 border-surface shadow-xl sm:block lg:-left-10 lg:-rotate-3">
              <StockPhoto photo={PHOTOS.studyBedroom} sizes="176px" className="aspect-[3/4] w-full" />
            </div>
            <div className="absolute -right-2 top-6 hidden items-center gap-2 rounded-2xl bg-surface/95 px-4 py-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur sm:flex">
              <span className="grid size-9 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name="shield" className="size-5" /></span>
              <span className="text-sm"><span className="block font-semibold">Police-checked hosts</span><span className="text-zinc-600">before rooms go live</span></span>
            </div>
            <div className="absolute -bottom-5 right-6 hidden items-center gap-2 rounded-2xl bg-surface/95 px-4 py-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur sm:flex">
              <span className="grid size-9 place-items-center rounded-full bg-amber-50 text-amber-700"><Icon name="sparkle" className="size-5" /></span>
              <span className="text-sm"><span className="block font-semibold">Matched on how you live</span><span className="text-zinc-600">routines, study, quiet</span></span>
            </div>
          </div>
        </Container>
      </section>

      {/* Trust */}
      <section aria-labelledby="trust-title" className="border-y border-zinc-200 bg-surface py-12">
        <Container>
          <h2 id="trust-title" className="sr-only">Why StudyNest Is Safe</h2>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST.map((t) => (
              <li key={t.title} className="flex gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={t.icon} /></span>
                <span>
                  <span className="block font-semibold text-zinc-900">{t.title}</span>
                  <span className="text-sm leading-relaxed text-zinc-600">{t.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Students */}
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="relative order-last lg:order-first">
            <div className="overflow-hidden rounded-[2rem] shadow-xl ring-1 ring-black/5">
              <StockPhoto photo={PHOTOS.friendsCafe} sizes="(min-width: 1024px) 540px, 90vw" className="aspect-[4/3] w-full" />
            </div>
            <div aria-hidden className="absolute -bottom-6 -right-6 -z-10 size-40 rounded-[2rem] bg-amber-100" />
          </div>
          <div>
            <Eyebrow>For students</Eyebrow>
            <Heading className="mb-5">Settle in Fast, so You Can Get on with Study</Heading>
            <CheckList
              items={[
                "Rooms in real homes near any Australian campus, TAFE or placement.",
                "A match score that explains why a room suits your routine and needs.",
                "Price check shows if rent is a good deal for the area.",
                "Travel times to your campus on every room, by foot, bike, car and public transport.",
              ]}
            />
            <div className="mt-8 flex flex-wrap gap-3">
              {prelaunch ? <ButtonLink href={INTEREST_HREF}>Register Your Interest</ButtonLink> : <ButtonLink href="/rooms">Find a Room</ButtonLink>}
              <ButtonLink href="/students" variant="secondary">How It Works for Students</ButtonLink>
            </div>
          </div>
        </div>
      </Section>

      {/* Hosts */}
      <Section tone="tint">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Eyebrow>For hosts</Eyebrow>
            <Heading className="mb-5">Your Spare Room Could Change Two Lives</Heading>
            <CheckList
              items={[
                "Listing is free. A service fee is taken only when rent is paid.",
                "Students find and apply for your room, and you choose who stays. We handle the checks, provide the agreement template and make rent payments safe.",
                "Rent goes straight to your own Stripe account.",
                "Real people to talk to if you need a hand.",
              ]}
            />
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/hosts">Become a Host</ButtonLink>
              <ButtonLink href="/hosts#calculator" variant="secondary">Estimate Your Earnings</ButtonLink>
            </div>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[2rem] shadow-xl ring-1 ring-black/5">
              <StockPhoto photo={PHOTOS.hostWelcome} sizes="(min-width: 1024px) 540px, 90vw" className="aspect-[4/3] w-full" />
            </div>
            <div aria-hidden className="absolute -left-6 -top-6 -z-10 size-40 rounded-[2rem] bg-brand-200/70" />
          </div>
        </div>
      </Section>

      {/* How it works */}
      <Section>
        <div className="mx-auto max-w-2xl text-center">
          <Eyebrow>How it works</Eyebrow>
          <Heading>Search. Match. Move In.</Heading>
        </div>
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            { icon: "search" as IconName, title: "Search", body: "Browse checked rooms near your campus with honest prices, travel times and photos you can zoom into." },
            { icon: "sparkle" as IconName, title: "Match", body: "See how well each room fits you, ask the host questions safely, and apply. The host decides who to offer it to." },
            { icon: "home" as IconName, title: "Move In", body: "Sign your agreement and pay rent online. Your host looks after the home, and we're here if something goes wrong." },
          ].map((s, i) => (
            <li key={s.title} className="group relative overflow-hidden rounded-3xl border border-zinc-200 bg-surface p-7 transition hover:-translate-y-1 hover:shadow-xl motion-reduce:transform-none">
              <span aria-hidden className="absolute -right-3 -top-6 font-display text-8xl font-extrabold text-brand-50">{i + 1}</span>
              <span className="relative grid size-12 place-items-center rounded-2xl bg-brand-600 text-white"><Icon name={s.icon} className="size-6" /></span>
              <h3 className="relative mt-5 text-xl font-bold tracking-tight">{s.title}</h3>
              <p className="relative mt-2 leading-relaxed text-zinc-600">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 text-center">
          <ButtonLink href="/how-it-works" variant="secondary">Read the Details</ButtonLink>
        </p>
        <Suspense fallback={null}>
          <AdSpot slot="home" className="mx-auto mt-12 max-w-3xl" />
        </Suspense>
      </Section>

      {/* Photo band */}
      <section className="relative h-72 overflow-hidden sm:h-96">
        <StockPhoto photo={PHOTOS.lectureBreak} sizes="100vw" className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-brand-deep/90 via-brand-deep/60 to-transparent" />
        <Container className="relative flex h-full items-center">
          <p className="max-w-lg font-display text-3xl font-bold leading-tight text-white sm:text-4xl">Study is hard enough. Finding somewhere to live shouldn&apos;t be.</p>
        </Container>
      </section>

      <Section tone="brand">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Heading>Be Part of Our 2027 Launch</Heading>
            <p className="mt-3 max-w-xl text-lg text-on-brand">
              {prelaunch
                ? "Hosts and students across Australia can register their interest now, and we'll keep you posted as we launch. It commits you to nothing."
                : "Hosts and students across Australia can create a free account now. It commits you to nothing."}
            </p>
          </div>
          {prelaunch ? (
            <ButtonLink href={INTEREST_HREF} variant="inverse">Register Your Interest</ButtonLink>
          ) : (
            <ButtonLink href="/sign-up" variant="inverse">Create a Free Account</ButtonLink>
          )}
        </div>
      </Section>

      <Container className="py-4">
        <PhotoCredits photos={photos} />
      </Container>
    </>
  );
}
