import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ButtonLink, Card, CheckList, Container, Eyebrow, Heading, Lead, NumberedSteps, Section } from "@/components/ui";
import { PhotoHero } from "@/components/photo-hero";
import { PhotoCredits } from "@/components/stock-photo";
import { PHOTOS } from "@/lib/photos";
import { INTEREST_HREF, publicStage } from "@/lib/public-site";
import { currentFeeRates } from "@/modules/host-earnings/fee-rates";
import { EarningsCalculator } from "./earnings-calculator";

export const metadata: Metadata = {
  title: "Become a Student Accommodation Host | StudyNest",
  description:
    "Rent your spare room to a student, anywhere in Australia. Free to list, you choose your student, and StudyNest is paid only when rent is paid. Estimate your earnings.",
  alternates: { canonical: "/hosts" },
};

export default function HostsPage() {
  return (
    <>
      <PhotoHero photo={PHOTOS.kitchenFriends} accent="amber">
        <Eyebrow>Become a host</Eyebrow>
        <Heading level={1}>Share Your Home. Support a Student. Earn Extra Income.</Heading>
        <Lead className="mt-6">
          Homes all over Australia have a spare room, and many students, apprentices and trainees can&apos;t find somewhere suitable to live. StudyNest
          lets students find and apply for your room, takes care of the checks, provides the agreement template and online signing, and makes paying rent safe and simple. You stay in charge of your home.
        </Lead>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          {publicStage() === "info" ? <ButtonLink href={INTEREST_HREF}>Register Your Interest</ButtonLink> : <ButtonLink href="/sign-up">Register as a Host</ButtonLink>}
          <ButtonLink href="#calculator" variant="secondary">Estimate Your Earnings</ButtonLink>
        </div>
      </PhotoHero>

      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <Heading className="mb-6">What StudyNest Does for You</Heading>
            <CheckList
              items={[
                "Checks the students who apply, and shows how well each one suits your room and household.",
                "Provides a clear written agreement template for you and your student to sign. The agreement is between the two of you.",
                "Makes rent easy: students pay securely online and the money goes straight to your own account, so you never chase payments.",
                "Stays involved for the whole stay, with help if problems come up.",
              ]}
            />
          </div>
          <Card className="bg-brand-50/50">
            <Heading level={3} className="mb-3">What It Costs</Heading>
            <p className="leading-relaxed text-zinc-700">
              Registering and listing your room is free. StudyNest earns a service fee only when rent is successfully
              paid. The calculator below uses the current fee, so the numbers you see are the numbers we use.
            </p>
          </Card>
        </div>
      </Section>

      <Section aria-labelledby="who-hosts-heading">
        <Eyebrow>Who can host</Eyebrow>
        <h2 id="who-hosts-heading" className="mb-3 text-3xl font-bold tracking-tight sm:text-4xl">Homeowners, Renters and Organisations</h2>
        <p className="mb-6 max-w-2xl leading-relaxed text-zinc-700">
          Most hosts are people with a spare room. Organisations can list too, with the same checks and the same tools.
        </p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Homeowners", "A spare room in the home you live in, or a granny flat on your block."],
            ["Renters subletting", "A room in a home you rent, with your landlord's written permission."],
            ["Boarding houses", "Registered boarding house operators listing their rooms."],
            ["Student accommodation", "Purpose-built student residences filling rooms and studios."],
            ["Universities and colleges", "University, college and TAFE housing reaching more students."],
            ["Other organisations", "Community and social housing providers with rooms for students."],
          ].map(([title, text]) => (
            <li key={title} className="rounded-xl bg-surface p-4 ring-1 ring-zinc-200">
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-zinc-600">{text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="tint" id="calculator" aria-labelledby="calculator-heading">
        <Eyebrow>Host earnings calculator</Eyebrow>
        <h2 id="calculator-heading" className="mb-3 text-3xl font-bold tracking-tight sm:text-4xl">
          What Could Your Room Earn?
        </h2>
        <p className="mb-10 max-w-2xl text-zinc-600">
          Adjust the numbers to suit your home. Everything updates as you type.
        </p>
        <Suspense fallback={<p className="text-zinc-600">Loading the calculator…</p>}>
          <Calculator />
        </Suspense>
      </Section>

      <Section>
        <Eyebrow>Getting started</Eyebrow>
        <Heading className="mb-10">Three Steps to Hosting</Heading>
        <NumberedSteps
          steps={[
            { title: "Create a Free Account", body: "Choose “a host with a room” when you sign up. It takes two minutes." },
            { title: "Tell Us About Your Home", body: "Your room, your household and what kind of student would fit in best." },
            { title: "Meet Your Student", body: "Students find your room and apply. You decide who stays, and we take care of the rest." },
          ]}
        />
      </Section>
      <Container className="pb-8"><PhotoCredits photos={[PHOTOS.kitchenFriends]} /></Container>
    </>
  );
}

// Reads the fee from the database on each request, so a fee change shows straight away.
async function Calculator() {
  await connection();
  const rates = await currentFeeRates();
  return <EarningsCalculator rates={rates} />;
}
