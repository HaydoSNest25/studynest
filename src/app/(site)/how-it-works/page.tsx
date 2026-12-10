import type { Metadata } from "next";
import { ButtonLink, Card, Eyebrow, Heading, Lead, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "How StudyNest works | Managed student accommodation",
  description:
    "How StudyNest matches students and hosts, handles agreements and rent, and supports both sides throughout the stay.",
  alternates: { canonical: "/how-it-works" },
};

const stages = [
  {
    title: "1. Registration and checks",
    body: "Hosts and students create a free account and tell us about themselves. Before anyone is matched, we confirm identities and check that the room is suitable.",
  },
  {
    title: "2. Matching",
    body: "We look at location, dates, budget, routines and household expectations, then suggest matches. Both sides can ask questions and say yes or no.",
  },
  {
    title: "3. Agreement",
    body: "Once both sides agree, StudyNest prepares a clear written agreement covering rent, house rules, notice periods and what happens if plans change.",
  },
  {
    title: "4. Rent and payouts",
    body: "Students pay rent through StudyNest. Hosts are paid on a regular schedule, minus StudyNest's management fee. Nobody has to chase anyone for money.",
  },
  {
    title: "5. Support during the stay",
    body: "Both host and student can contact StudyNest about anything from a maintenance issue to a disagreement. We help sort it out early.",
  },
  {
    title: "6. Renewal or moving on",
    body: "When the agreement ends, the stay can be renewed. If it ends early, we help the student find somewhere else and the host find a new student.",
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <Section tone="tint">
        <Eyebrow>How it works</Eyebrow>
        <Heading level={1}>More than a listing. A managed stay.</Heading>
        <Lead className="mt-6">
          StudyNest doesn&apos;t just introduce people and step away. We look after the arrangement for its whole life,
          so hosts and students can get on with living.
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
        <div className="mt-12 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/hosts">For hosts</ButtonLink>
          <ButtonLink href="/students" variant="secondary">For students</ButtonLink>
        </div>
      </Section>
    </>
  );
}
