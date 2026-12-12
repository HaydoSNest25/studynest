"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { OrganisationTermsError, saveOrganisationTerms, stopUsingOrganisationTerms, termsSchema } from "@/modules/hosts/organisation-terms";

const back = (q: string): never => redirect(`/host/agreement-terms?${q}`);

export async function saveTermsAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const parsed = termsSchema.safeParse({ body: form.get("body") });
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  try {
    await saveOrganisationTerms(getDb(), me.id, parsed.data);
  } catch (error) {
    if (error instanceof OrganisationTermsError) return back(`error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  back("saved=1");
}

export async function stopTermsAction() {
  const me = await requireUser({ roles: ["host"] });
  await stopUsingOrganisationTerms(getDb(), me.id);
  back("removed=1");
}
