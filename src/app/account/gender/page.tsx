import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { BrandLoader } from "@/components/brand-loader";
import { getDb } from "@/db";
import { hostProfiles } from "@/db/schema";
import { GENDER_LABEL, GENDERS, getGender, HOUSEHOLD_LABEL, householdChoices, HOUSEHOLDS } from "@/modules/accounts/gender";
import { requireUser } from "@/modules/auth/server";
import { saveGenderAction, saveHouseholdAction } from "./actions";

export const metadata: Metadata = { title: "Gender and Pronouns · StudyNest" };

const input = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

const HOUSEHOLD_HELP: Record<(typeof HOUSEHOLDS)[number], string> = {
  anyone: "Students of any gender can apply.",
  women: "Only students who say they're a woman can see and apply for your rooms.",
  women_non_binary: "Only students who say they're a woman or non-binary can see and apply for your rooms.",
  men: "Only students who say they're a man can see and apply for your rooms.",
};

export default function GenderPage({ searchParams }: PageProps<"/account/gender">) {
  return (
    <>
      <Link href="/account" className="text-sm font-medium text-brand-700 hover:underline">← Your account</Link>
      <div className="mt-3" />
      <PageHeader title="Gender and Pronouns" intro="All optional. Your gender is never shown to anyone. Pronouns are shown next to your name if you add them." />
      <Suspense fallback={<BrandLoader />}>
        <Forms searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Forms({ searchParams }: Pick<PageProps<"/account/gender">, "searchParams">) {
  const user = await requireUser();
  const db = getDb();
  const sp = await searchParams;
  const g = await getGender(db, user.id);
  const [host] = user.roles.includes("host") ? await db.select({ household: hostProfiles.householdGender }).from(hostProfiles).where(eq(hostProfiles.userId, user.id)) : [];
  const choices = householdChoices(g.gender);
  return (
    <div className="space-y-6">
      {typeof sp.ok === "string" && <Alert tone="info">{sp.ok}</Alert>}
      {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}

      <Panel title="About You" icon="user">
        <form action={saveGenderAction} className="max-w-xl space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Gender (optional)</span>
            <select name="gender" defaultValue={g.gender ?? ""} className={input}>
              <option value="">Not set</option>
              {GENDERS.map((x) => <option key={x} value={x}>{GENDER_LABEL[x]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">If you&apos;re describing it yourself (optional)</span>
            <input name="genderDescribed" maxLength={60} defaultValue={g.genderDescribed ?? ""} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Pronouns (optional)</span>
            <span className="mb-1 block text-sm text-zinc-600">Shown next to your name, for example she/her, he/him or they/them.</span>
            <input name="pronouns" maxLength={40} defaultValue={g.pronouns ?? ""} className={input} />
          </label>
          <div className="rounded-lg bg-brand-50 p-4 text-sm text-brand-900">
            <p className="font-semibold">How we use this</p>
            <p className="mt-1">
              Some hosts choose a same-gender household, such as a woman sharing her home only with women. We use your gender only to
              show you the homes you can apply for. Hosts, other students and the public never see it.
            </p>
          </div>
          <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Save</button>
        </form>
      </Panel>

      {host && (
        <Panel title="Who Can Live in Your Home" icon="home" id="household">
          <form action={saveHouseholdAction} className="max-w-xl space-y-3">
            <fieldset className="space-y-3">
              <legend className="mb-1 text-sm text-zinc-600">
                You can choose a household that includes your own gender, such as women-only if you&apos;re a woman. This is shown on your rooms.
              </legend>
              {HOUSEHOLDS.filter((h) => choices.includes(h)).map((h) => (
                <label key={h} className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                  <input type="radio" name="household" value={h} defaultChecked={host.household === h} className="mt-1" />
                  <span>
                    <span className="block font-medium">{HOUSEHOLD_LABEL[h]}</span>
                    <span className="text-sm text-zinc-600">{HOUSEHOLD_HELP[h]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {choices.length === 1 && (
              <p className="text-sm text-zinc-600">To choose a same-gender household, set your gender above first.</p>
            )}
            <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Save Household</button>
          </form>
        </Panel>
      )}
    </div>
  );
}
