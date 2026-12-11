import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { MapsChoice } from "./maps-choice";

export const metadata: Metadata = { title: "Cookies · StudyNest", description: "The cookies StudyNest uses and the choices you have." };

const ROWS = [
  ["Sign-in", "StudyNest", "Keeps you signed in and protects forms from forgery. Needed for the site to work.", "Always on"],
  ["Display settings", "StudyNest (stored in your browser)", "Remembers light or dark mode, text size, contrast and your map choice.", "Always on, never sent to us"],
  ["Maps", "Google", "Shows approximate areas and room pins on a map. Google may set its own cookies.", "Only after you choose Show maps"],
  ["Bot check", "Cloudflare Turnstile", "Checks that a sign-up or contact message isn't from a bot, when switched on.", "Only on those forms"],
] as const;

export default function CookiesPage() {
  return (
    <Container className="max-w-3xl py-12">
      <h1 className="font-display text-3xl font-bold tracking-tight">Cookies</h1>
      <p className="mt-3 text-zinc-700">
        StudyNest uses only the cookies it needs to work. There are no advertising or tracking cookies. Anything from another company loads only where it&apos;s needed, and maps only after you say yes.
      </p>
      <div className="mt-8 overflow-x-auto rounded-2xl border border-zinc-200 bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Cookies and similar storage StudyNest uses</caption>
          <thead className="bg-zinc-50 text-zinc-700">
            <tr><th scope="col" className="px-4 py-3">What</th><th scope="col" className="px-4 py-3">From</th><th scope="col" className="px-4 py-3">Why</th><th scope="col" className="px-4 py-3">When</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {ROWS.map(([what, from, why, when]) => (
              <tr key={what}><th scope="row" className="px-4 py-3 font-semibold">{what}</th><td className="px-4 py-3">{from}</td><td className="px-4 py-3 text-zinc-700">{why}</td><td className="px-4 py-3">{when}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <section aria-labelledby="choices" className="mt-8 rounded-2xl border border-zinc-200 bg-surface p-6">
        <h2 id="choices" className="text-lg font-semibold">Your choice for this browser</h2>
        <MapsChoice />
      </section>
    </Container>
  );
}
