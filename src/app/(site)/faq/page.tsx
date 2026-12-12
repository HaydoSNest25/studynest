import type { Metadata } from "next";
import { ButtonLink, Eyebrow, Heading, Lead, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "Frequently Asked Questions | StudyNest",
  description: "Answers for hosts and students about StudyNest, the student accommodation marketplace across Australia.",
  alternates: { canonical: "/faq" },
};

const groups: { title: string; items: { q: string; a: string }[] }[] = [
  {
    title: "For Hosts",
    items: [
      { q: "How much does it cost to list my room?", a: "Nothing. Registering and listing are free. StudyNest earns a service fee only when rent is paid. The current fee is shown in the earnings calculator on the Become a host page." },
      { q: "Can organisations list rooms?", a: "Yes. Boarding houses, purpose-built student accommodation, university and college housing, and other organisations can host as well as homeowners and renters subletting with permission. Choose who is hosting when you sign up, and our team checks your details and any registration before your rooms go live." },
      { q: "Who decides which student stays with me?", a: "You do. Students apply, you see how well they fit and whether the rent is covered, and you decide who to offer the room to. StudyNest never chooses for you." },
      { q: "How do I get paid?", a: "Students pay rent online into your own Stripe account, and StudyNest's service fee is taken on the way. Bank transfer and Centrepay can go straight to you." },
      { q: "What if something goes wrong?", a: "Talk to your student first. If you can't sort it out, or anyone feels unsafe, report it in StudyNest and our team will help. We can explain options and step in on safety, scams and disputes, but we don't manage your property." },
      { q: "Is StudyNest my property manager?", a: "No. StudyNest is a marketplace, not a property manager or real estate agent. You look after your home, repairs and house rules, and the agreement is between you and your student." },
      { q: "Do I need to declare the income?", a: "Hosting income may need to be declared for tax. Every situation is different, so please check with your accountant or the ATO." },
    ],
  },
  {
    title: "For Students",
    items: [
      { q: "Where is StudyNest available?", a: "We're launching across Australia in 2027, starting in towns with universities, TAFE campuses and placement providers." },
      { q: "Do I need a rental history?", a: "No, StudyNest doesn't require one, and many students are renting for the first time. Each host decides who to offer their room to, so a host may still ask about references or past rentals." },
      { q: "How do I pay rent?", a: "Securely online, straight to your host, on the schedule in your agreement, or by bank transfer or Centrepay if your host offers it. You'll always know what you're paying and when." },
      { q: "Who fixes things if something breaks?", a: "Your host. Repairs and maintenance are the host's job. Raise a maintenance request from your booking in StudyNest: it goes to your host and keeps a dated record. If it's urgent or unsafe, call your host too, and 000 in an emergency." },
      { q: "Who do I talk to if I have a problem?", a: "For the room and the home, your host. For anything that isn't right between you and your host, a safety concern or a suspected scam, report it in StudyNest or press Message us and our team will help." },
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
        <Heading level={1}>Questions, Answered</Heading>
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
                      <span aria-hidden className="text-2xl text-brand-700 transition group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 leading-relaxed text-zinc-600">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-12">
          <ButtonLink href="/contact">Ask Us a Question</ButtonLink>
        </div>
      </Section>
    </>
  );
}
