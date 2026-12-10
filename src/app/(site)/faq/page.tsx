import type { Metadata } from "next";
import { ButtonLink, Eyebrow, Heading, Lead, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "Frequently asked questions | StudyNest",
  description: "Answers for hosts and students about StudyNest's managed student accommodation in regional NSW.",
  alternates: { canonical: "/faq" },
};

const groups: { title: string; items: { q: string; a: string }[] }[] = [
  {
    title: "For hosts",
    items: [
      { q: "How much does it cost to list my room?", a: "Nothing. Registering and listing are free. StudyNest earns a management fee only when rent is successfully paid. The current fee is shown in the earnings calculator on the Become a host page." },
      { q: "Who decides which student stays with me?", a: "You do. We suggest students who suit your household, and you can ask questions before saying yes." },
      { q: "How do I get paid?", a: "Students pay rent through StudyNest, and we pay you on a regular schedule after the management fee. You don't need to collect money yourself." },
      { q: "What if something goes wrong?", a: "Contact StudyNest. We help with problems early, from small misunderstandings to ending an arrangement properly if it isn't working." },
      { q: "Do I need to declare the income?", a: "Hosting income may need to be declared for tax. Every situation is different, so please check with your accountant or the ATO." },
    ],
  },
  {
    title: "For students",
    items: [
      { q: "Where is StudyNest available?", a: "We're launching across regional NSW in 2027, starting in towns with universities, TAFE campuses and placement providers." },
      { q: "Do I need a rental history?", a: "No. Many students are renting for the first time. We look at the whole picture, not just past rentals." },
      { q: "How do I pay rent?", a: "Through StudyNest, on the schedule in your agreement. You'll always know what you're paying and when." },
      { q: "Who do I talk to if I have a problem?", a: "StudyNest. Supporting students during their stay is a core part of what we do." },
    ],
  },
  {
    title: "About StudyNest",
    items: [
      { q: "Is StudyNest part of a university?", a: "No. StudyNest is an independent company based in Wagga Wagga, NSW." },
      { q: "When does StudyNest launch?", a: "We're signing up hosts now and launching for students in 2027." },
    ],
  },
];

export default function FaqPage() {
  return (
    <>
      <Section tone="tint">
        <Eyebrow>FAQ</Eyebrow>
        <Heading level={1}>Questions, answered</Heading>
        <Lead className="mt-6">Can&apos;t find what you need? Get in touch and a real person will reply.</Lead>
      </Section>
      <Section>
        <div className="max-w-3xl space-y-12">
          {groups.map((g) => (
            <div key={g.title}>
              <Heading className="mb-6">{g.title}</Heading>
              <div className="divide-y divide-zinc-200 border-y border-zinc-200">
                {g.items.map((item) => (
                  <details key={item.q} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span aria-hidden className="text-2xl text-brand-600 transition group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 leading-relaxed text-zinc-600">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-12">
          <ButtonLink href="/contact">Ask us a question</ButtonLink>
        </div>
      </Section>
    </>
  );
}
