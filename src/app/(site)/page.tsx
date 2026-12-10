import type { Metadata } from "next";
import Image from "next/image";
import { ButtonLink, Card, CheckList, Container, Eyebrow, Heading, Lead, NumberedSteps, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "StudyNest | Managed student accommodation in regional NSW",
  description:
    "StudyNest connects students with welcoming hosts across regional NSW, and manages the arrangement from first match to move-out. Launching 2027.",
  alternates: { canonical: "/" },
};

const organisation = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "StudyNest",
  description: "Managed student accommodation for regional NSW.",
  areaServed: "New South Wales, Australia",
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organisation) }} />

      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-surface">
        <Image
          src="/brand/studynest-mark.svg"
          alt=""
          width={640}
          height={640}
          priority
          className="pointer-events-none absolute -right-40 -top-24 hidden w-[40rem] opacity-[0.07] md:block"
        />
        <Container className="relative py-20 sm:py-28">
          <Eyebrow>Regional NSW · Launching 2027</Eyebrow>
          <Heading level={1} className="max-w-3xl">
            Your spare room could change two lives.
          </Heading>
          <Lead className="mt-6">
            StudyNest matches students who are moving to regional NSW with welcoming local hosts, then looks after the
            arrangement from the first hello to the final week.
          </Lead>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/hosts">Become a host</ButtonLink>
            <ButtonLink href="/students" variant="secondary">
              I&apos;m a student
            </ButtonLink>
          </div>
        </Container>
      </section>

      <Section>
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <Eyebrow>For hosts</Eyebrow>
            <Heading level={3} className="mb-4">
              Earn from a room you already have
            </Heading>
            <CheckList
              items={[
                "Listing is free. StudyNest is paid only when rent is paid.",
                "We do the matching, agreements and rent collection.",
                "Real people to call if anything goes wrong.",
              ]}
            />
            <ButtonLink href="/hosts#calculator" variant="secondary" className="mt-6">
              Estimate your earnings
            </ButtonLink>
          </Card>
          <Card>
            <Eyebrow>For students</Eyebrow>
            <Heading level={3} className="mb-4">
              A safe, affordable place to study from
            </Heading>
            <CheckList
              items={[
                "Rooms in real homes, close to campus, TAFE or placement.",
                "Matched on study habits, routines and what matters to you.",
                "Support from StudyNest for as long as you stay.",
              ]}
            />
            <ButtonLink href="/students" variant="secondary" className="mt-6">
              How it works for students
            </ButtonLink>
          </Card>
        </div>
      </Section>

      <Section tone="tint">
        <Eyebrow>How it works</Eyebrow>
        <Heading className="mb-10">Managed from start to finish</Heading>
        <NumberedSteps
          steps={[
            { title: "Register", body: "Hosts tell us about their home and room. Students tell us where and what they're studying." },
            { title: "Get matched", body: "We check both sides and suggest matches that suit everyone's routines and expectations." },
            { title: "Live well", body: "Agreements, rent and payouts run through StudyNest, with support whenever you need it." },
          ]}
        />
        <p className="mt-8">
          <ButtonLink href="/how-it-works" variant="secondary">Read the details</ButtonLink>
        </p>
      </Section>

      <Section tone="brand">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Heading>Be one of our first hosts</Heading>
            <p className="mt-3 max-w-xl text-lg text-on-brand">
              We&apos;re welcoming hosts across regional NSW ahead of our 2027 launch. Creating an account is free and
              commits you to nothing.
            </p>
          </div>
          <ButtonLink href="/sign-up" variant="inverse">Create a free account</ButtonLink>
        </div>
      </Section>
    </>
  );
}
