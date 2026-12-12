import type { Metadata } from "next";
import { ButtonLink, Card, CheckList, Container, Eyebrow, Heading, Lead, NumberedSteps, Section } from "@/components/ui";
import { PhotoHero } from "@/components/photo-hero";
import { PhotoCredits } from "@/components/stock-photo";
import { PHOTOS } from "@/lib/photos";
import { INTEREST_HREF, isPublicLaunch } from "@/lib/public-site";

export const metadata: Metadata = {
  title: "Student Accommodation Across Australia | StudyNest",
  description:
    "Safe, affordable rooms in welcoming homes for university, TAFE and placement students across Australia. Search. Match. Move In. Launching 2027.",
  alternates: { canonical: "/students" },
};

export default function StudentsPage() {
  // Before launch (D-079) students register interest rather than create an account.
  const prelaunch = isPublicLaunch();
  const cta = prelaunch
    ? <ButtonLink href={INTEREST_HREF}>Register Your Interest</ButtonLink>
    : <ButtonLink href="/sign-up">Create a Free Account</ButtonLink>;
  return (
    <>
      <PhotoHero photo={PHOTOS.studentDesk}>
        <Eyebrow>For students</Eyebrow>
        <Heading level={1}>A Room That Feels Like a Home, Wherever You Study.</Heading>
        <Lead className="mt-6">
          Moving for uni, TAFE, an apprenticeship or a placement is a big step. StudyNest helps you find a room in a
          welcoming home near any Australian campus, and stays with you for the whole stay.
        </Lead>
        <div className="mt-8">
          {cta}
        </div>
      </PhotoHero>

      <Section>
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <Heading level={3} className="mb-3">Affordable</Heading>
            <p className="leading-relaxed text-zinc-600">
              Rooms in existing homes are often cheaper than renting a whole place, with bills easier to understand.
            </p>
          </Card>
          <Card>
            <Heading level={3} className="mb-3">Safer</Heading>
            <p className="leading-relaxed text-zinc-600">
              Hosts are checked before they can welcome students, and every stay has a written agreement.
            </p>
          </Card>
          <Card>
            <Heading level={3} className="mb-3">Supported</Heading>
            <p className="leading-relaxed text-zinc-600">
              If something isn&apos;t working, you can talk to StudyNest rather than sorting it out on your own.
            </p>
          </Card>
        </div>
      </Section>

      <Section tone="tint">
        <Eyebrow>How it works</Eyebrow>
        <Heading className="mb-10">From Enquiry to Moving In</Heading>
        <NumberedSteps
          steps={[
            { title: "Tell Us What You Need", body: "Where you're studying, when you start, your budget and how you like to live." },
            { title: "Choose Your Match", body: "We suggest rooms with hosts who suit you. Ask questions before you decide." },
            { title: "Move in with Support", body: "Sign your agreement with your host, pay rent securely online straight to them, and get help whenever you need it." },
          ]}
        />
      </Section>

      <Section>
        <div className="grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <Heading className="mb-4">Who StudyNest Is For</Heading>
            <CheckList
              items={[
                "University students at any Australian campus, city or regional.",
                "TAFE and vocational students, apprentices and trainees.",
                "Anyone with a USI (Unique Student Identifier) or enrolled in study, at any age.",
                "Students on placements, such as nursing, teaching, medicine and allied health.",
                "International students, including before you arrive in Australia.",
              ]}
            />
          </div>
          <Card className="bg-brand-50/50">
            <Heading level={3} className="mb-3">Launching in 2027</Heading>
            <p className="mb-6 leading-relaxed text-zinc-700">
              {prelaunch
                ? "We're building our network of hosts now. Register your interest and we'll be in touch as rooms open in your area."
                : "We're building our network of hosts now. Create a free account and we'll be in touch as rooms open in your area."}
            </p>
            {cta}
          </Card>
        </div>
      </Section>
      <Container className="pb-8"><PhotoCredits photos={[PHOTOS.studentDesk]} /></Container>
    </>
  );
}
