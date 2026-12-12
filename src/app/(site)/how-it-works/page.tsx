import type { Metadata } from "next";
import { ButtonLink, Card, Eyebrow, Heading, Lead, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "How StudyNest Works | Search. Match. Move In.",
  description:
    "How StudyNest connects students and hosts, what we do, and what stays between the student and the host.",
  alternates: { canonical: "/how-it-works" },
};

const stages = [
  {
    title: "1. Registration and checks",
    body: "Hosts and students create a free account. We confirm identities, check the host's right to rent the room and their police check, and review each listing before it goes live.",
  },
  {
    title: "2. Matching",
    body: "Students search and see how well each room fits their location, dates, budget and needs, then apply. The host reviews applications and decides who to offer the room to. StudyNest doesn't choose or approve tenants.",
  },
  {
    title: "3. Agreement",
    body: "The host makes an offer and both sides sign online. The agreement is between the student and the host, covering rent, house rules and notice. StudyNest provides the template and the signing.",
  },
  {
    title: "4. Rent and payouts",
    body: "Students pay rent online, straight to the host's Stripe account, and StudyNest's service fee is taken on the way. Nobody has to chase anyone for money.",
  },
  {
    title: "5. Support during the stay",
    body: "The host looks after the home. Students raise repairs and maintenance with their host through StudyNest, so there's a record. If something goes wrong between you, or anyone feels unsafe, tell us and we'll help.",
  },
  {
    title: "6. Renewal or moving on",
    body: "When the agreement ends, both sides can leave a review. Hosts can write a reference, and the room can be listed again.",
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <Section tone="tint">
        <Eyebrow>How it works</Eyebrow>
        <Heading level={1}>Search. Match. Move In.</Heading>
        <Lead className="mt-6">
          StudyNest is a marketplace. We check people and rooms, make matching and paperwork easy, and help when
          something goes wrong. We aren&apos;t a property manager or a real estate agent: the host runs their home
          and decides who stays.
        </Lead>
      </Section>
      <Section>
        <div className="grid gap-6 md:grid-cols-2">
          {stages.map((s) => (
            <Card key={s.title}>
              <Heading level={3} className="mb-3">{s.title}</Heading>
              <p className="leading-relaxed text-zinc-600">{s.body}</p>
            </Card>
          ))}
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <Card>
            <Heading level={3} className="mb-3">What StudyNest Does</Heading>
            <ul className="list-disc space-y-2 pl-5 text-zinc-600">
              <li>Checks identities, hosts&apos; right to rent the room and hosts&apos; police checks</li>
              <li>Reviews listings before they go live</li>
              <li>Shows how well each room fits a student</li>
              <li>Provides the agreement template, online signing and the safe transfer of rent from student to host</li>
              <li>Keeps a record of messages, payments and maintenance requests</li>
              <li>Steps in on safety concerns, scams and disputes</li>
            </ul>
          </Card>
          <Card>
            <Heading level={3} className="mb-3">What the Host Does</Heading>
            <ul className="list-disc space-y-2 pl-5 text-zinc-600">
              <li>Decides which student to offer the room to</li>
              <li>Sets the rent and house rules</li>
              <li>Looks after the home, repairs and maintenance</li>
              <li>Is the other party to the agreement with the student</li>
            </ul>
          </Card>
        </div>
        <div className="mt-12 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/hosts">For Hosts</ButtonLink>
          <ButtonLink href="/students" variant="secondary">For Students</ButtonLink>
        </div>
      </Section>
    </>
  );
}
