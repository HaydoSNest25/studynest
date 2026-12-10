import type { Metadata } from "next";
import { Eyebrow, Heading, Lead, Section } from "@/components/ui";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = {
  title: "Contact StudyNest",
  description: "Questions about hosting a student or finding accommodation in regional NSW? Send StudyNest a message.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <Section tone="tint">
        <Eyebrow>Contact</Eyebrow>
        <Heading level={1}>Talk to a real person</Heading>
        <Lead className="mt-6">
          Thinking about hosting, looking for a room, or working with students in your organisation? Send us a message.
        </Lead>
      </Section>
      <Section>
        <div className="max-w-2xl rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8">
          <ContactForm />
        </div>
      </Section>
    </>
  );
}
