import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { hostProfiles } from "@/db/schema";
import { requireUser } from "@/modules/auth/server";
import { activeOrganisationTerms } from "@/modules/hosts/organisation-terms";
import { isOrganisation } from "@/modules/hosts/sections";
import { OCCUPANCY_DEFAULT_TERMS } from "@/modules/agreements/templates/occupancy-v1";
import { saveTermsAction, stopTermsAction } from "./actions";

const field = "mt-1 block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/30";
const button = "whitespace-nowrap rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover";

export default function AgreementTermsPage(props: PageProps<"/host/agreement-terms">) {
  return (
    <>
      <PageHeader
        title="Agreement Terms"
        intro="Boarding houses, student residences and universities can use their own resident terms. StudyNest puts them inside its occupancy agreement, with the key details, deposit rules and online signing around them."
      />
      <Suspense fallback={<div aria-busy className="h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Terms {...props} />
      </Suspense>
    </>
  );
}

async function Terms({ searchParams }: PageProps<"/host/agreement-terms">) {
  const me = await requireUser({ roles: ["host"] });
  const q = await searchParams;
  const db = getDb();
  const [p] = await db.select({ kind: hostProfiles.kind }).from(hostProfiles).where(eq(hostProfiles.userId, me.id));
  if (!isOrganisation(p?.kind)) {
    return (
      <Panel title="Only for organisations" icon="key">
        <p className="text-sm text-zinc-700">
          Rooms in your own home use StudyNest&apos;s lodger agreement, and granny flats use the standard tenancy agreement for their state,
          so there&apos;s nothing to set up here.
        </p>
      </Panel>
    );
  }
  const terms = await activeOrganisationTerms(db, me.id);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <Panel title={terms ? `Your terms (version ${terms.version})` : "Add your terms"} icon="key">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.saved && <Alert tone="info">Saved. New offers use these terms; offers already sent keep the words they were sent with.</Alert>}
        {q.removed && <Alert tone="info">New offers now use StudyNest&apos;s draft terms.</Alert>}
        <form action={saveTermsAction} className="space-y-3">
          <label className="block text-sm font-medium">
            Your resident terms (plain text)
            <textarea name="body" required minLength={200} maxLength={40000} rows={18} defaultValue={terms?.body ?? ""} className={`${field} font-mono text-sm`} />
          </label>
          <p className="text-xs text-zinc-500">
            Your terms must follow the law for your state (for example the NSW occupancy principles). StudyNest doesn&apos;t check them, and
            they can&apos;t take away a resident&apos;s rights. Keep fees and the deposit consistent with what you offer.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={button}>Save Terms</button>
          </div>
        </form>
        {terms && (
          <form action={stopTermsAction} className="mt-4">
            <button type="submit" className="text-sm font-semibold text-brand-700 underline">Use StudyNest&apos;s Draft Terms Instead</button>
          </form>
        )}
      </Panel>
      <Panel title="If you don't add your own" icon="check">
        <p className="mb-2 text-sm text-zinc-700">New offers use StudyNest&apos;s draft terms, which a lawyer hasn&apos;t approved yet:</p>
        <p className="whitespace-pre-line text-sm text-zinc-600">{OCCUPANCY_DEFAULT_TERMS}</p>
      </Panel>
    </div>
  );
}
