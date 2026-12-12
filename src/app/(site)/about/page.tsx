import type { Metadata } from "next";
import { ButtonLink, Card, Container, Eyebrow, Heading, Lead, Section } from "@/components/ui";
import { Icon } from "@/components/app/icons";
import { PhotoHero } from "@/components/photo-hero";
import { PhotoCredits, StockPhoto } from "@/components/stock-photo";
import { PHOTOS } from "@/lib/photos";
import { isPublicLaunch } from "@/lib/public-site";
import { ACKNOWLEDGEMENT, COMPANY, formatAbn } from "@/lib/company";

export const metadata: Metadata = {
  title: "About StudyNest | Student Accommodation in Real Homes",
  description:
    "Why StudyNest exists: to help students, apprentices and trainees find a safe, affordable room near where they study, with hosts who want to welcome them.",
  alternates: { canonical: "/about" },
};

const VALUES = [
  { icon: "shield", title: "Safety First", body: "Every host is identity-checked and police-checked before a room goes live. We would rather grow slowly than cut corners." },
  { icon: "sparkle", title: "Honest and Clear", body: "Prices include everything you pay. Paid placements are labelled as paid. If we don't know something yet, we say so." },
  { icon: "users", title: "Good Matches", body: "Homes work when people suit each other. We match on routines, study habits and how people like to live, not just price." },
  { icon: "home", title: "Your Home, Your Call", body: "Hosts decide who stays and run their own homes. Students and hosts agree the rules together, in writing, before anyone moves in." },
] as const;

export default function AboutPage() {
  return (
    <>
      <PhotoHero photo={PHOTOS.friendsCafe}>
        <Eyebrow>About us</Eyebrow>
        <Heading level={1}>Somewhere Good to Live Shouldn&apos;t Be the Hard Part of Studying.</Heading>
        <Lead className="mt-6">
          Every year, students, apprentices and trainees move towns for study or a placement and struggle to find a room
          they can afford, near where they need to be, with people they feel safe around. Meanwhile, homes across Australia
          have a spare room sitting empty. StudyNest connects the two.
        </Lead>
      </PhotoHero>

      <Section>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div className="relative mx-auto w-full max-w-md lg:order-last">
            <div className="aspect-[4/5] overflow-hidden rounded-[2rem] shadow-xl ring-1 ring-black/5 lg:rotate-1">
              <StockPhoto photo={PHOTOS.studyBedroom} sizes="(min-width: 1024px) 420px, 90vw" className="h-full w-full" />
            </div>
          </div>
          <div>
            <Eyebrow>Our mission</Eyebrow>
            <Heading className="mb-5">Search. Match. Move In.</Heading>
            <div className="space-y-4 text-lg leading-relaxed text-zinc-700">
              <p>
                We&apos;re building a marketplace where students find a room in a welcoming home near any Australian campus,
                TAFE or placement, and hosts earn extra income by sharing a room they already have.
              </p>
              <p>
                StudyNest is a marketplace, not a landlord or property manager. Hosts run their own homes and choose who
                stays. We check hosts, help people find a good match, provide the agreement template and make sure rent reaches the host safely,
                so both sides can get on with living.
              </p>
              <p>StudyNest is an Australian company, launching in 2027.</p>
            </div>
          </div>
        </div>
      </Section>

      <Section tone="tint">
        <Eyebrow>What we stand for</Eyebrow>
        <Heading className="mb-10">Our Values</Heading>
        <ul className="grid gap-6 sm:grid-cols-2">
          {VALUES.map((v) => (
            <li key={v.title}>
              <Card className="h-full">
                <span className="mb-4 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={v.icon} className="size-6" /></span>
                <Heading level={3} className="mb-2">{v.title}</Heading>
                <p className="leading-relaxed text-zinc-600">{v.body}</p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="brand">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Heading>Come and Build It with Us</Heading>
            <p className="mt-3 max-w-xl text-lg text-on-brand">
              Whether you need a room, have one to share, or want to work with us, we&apos;d love to hear from you.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            {!isPublicLaunch() && <ButtonLink href="/rooms" variant="inverse">Find a Room</ButtonLink>}
            <ButtonLink href="/hosts" variant="inverse">Become a Host</ButtonLink>
            <ButtonLink href="/careers" variant="inverse">Careers</ButtonLink>
          </div>
        </div>
      </Section>
      <Container className="pt-8">
        <p className="text-sm leading-relaxed text-zinc-600">{ACKNOWLEDGEMENT}</p>
        <p className="mt-2 text-sm text-zinc-600">{COMPANY.legalName} · ABN {formatAbn(COMPANY.abn)}</p>
      </Container>
      <Container className="pb-8"><PhotoCredits photos={[PHOTOS.friendsCafe, PHOTOS.studyBedroom]} /></Container>
    </>
  );
}
