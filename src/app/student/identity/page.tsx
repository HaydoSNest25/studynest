import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { Alert } from "@/components/form";
import { PhotoId } from "@/components/identity/photo-id";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getIdentitySession, identityOk, identityState } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { beginStudentIdentity, checkStudentIdentity } from "./actions";

export default function StudentIdentityPage(props: PageProps<"/student/identity">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Body {...props} />
    </Suspense>
  );
}

async function Body({ searchParams }: PageProps<"/student/identity">) {
  const me = await requireUser({ roles: ["student"] });
  const params = await searchParams;
  const db = getDb();
  const on = identityClient() !== null;
  const [session, ok] = await Promise.all([getIdentitySession(db, me.id), identityOk(db, me.id)]);
  const state = ok ? "passed" : identityState(session);
  return (
    <>
      <Link href="/student" className="text-sm text-brand-700 underline">Back to your profile</Link>
      <PageHeader
        title="Verify your photo ID"
        intro="Before your first application, Stripe checks your photo ID and a quick selfie, once. It's free for you, and hosts see that you're ID-verified."
      />
      <div className="mb-6 space-y-3">
        {typeof params.error === "string" && <Alert>{params.error}</Alert>}
        {params.checked && state === "passed" && <Alert tone="info">Done. Your photo ID is verified, so you can apply for rooms.</Alert>}
      </div>
      {on || ok ? (
        <PhotoId state={state} begin={beginStudentIdentity} check={checkStudentIdentity} nameField="Your profile" />
      ) : (
        <Alert tone="info">Photo ID checks aren&apos;t switched on yet, so you can apply without one for now.</Alert>
      )}
    </>
  );
}
