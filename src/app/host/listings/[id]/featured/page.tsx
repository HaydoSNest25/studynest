import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { confirmFeature, FeatureError, featuredUntil } from "@/modules/featured/featured";
import { featureCheckoutClient } from "@/modules/featured/server";

const day = (d: Date) => new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", dateStyle: "long", timeStyle: "short" }).format(d);

export default function FeaturedReturnPage(props: PageProps<"/host/listings/[id]/featured">) {
  return (
    <Suspense fallback={<BrandLoader label="Checking your payment" />}>
      <Result {...props} />
    </Suspense>
  );
}

async function Result({ params, searchParams }: PageProps<"/host/listings/[id]/featured">) {
  const me = await requireUser({ roles: ["host"] });
  const id = Number((await params).id);
  const q = await searchParams;
  const order = Number(q.order);
  const session = typeof q.session === "string" ? q.session : "";
  const checkout = featureCheckoutClient();
  let message: string;
  let ok = false;
  try {
    if (!checkout || !Number.isSafeInteger(order) || !session) throw new FeatureError("We couldn't find that payment.");
    const done = await confirmFeature(getDb(), checkout, { hostId: me.id, featureId: order, sessionId: session });
    if (done) {
      ok = true;
      const until = await featuredUntil(getDb(), id);
      message = `Your room is featured${until ? ` until ${day(until)}` : ""}. It shows first, labelled "Featured · paid", in searches it matches.`;
    } else {
      message = "Stripe hasn't confirmed the payment yet. Give it a minute, then check again.";
    }
  } catch (e) {
    if (!(e instanceof FeatureError)) throw e;
    message = e.message;
  }
  return (
    <>
      <PageHeader title={ok ? "Room featured" : "Featuring your room"} />
      <div className={`rounded-2xl border p-6 ${ok ? "border-brand-200 bg-brand-50 text-brand-900" : "border-amber-200 bg-amber-50 text-amber-900"}`} role="status">
        <p>{message}</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        {!ok && <Link href={`/host/listings/${id}/featured?order=${order}&session=${encodeURIComponent(session)}`} className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white">Check again</Link>}
        <Link href={`/host/listings/${id}`} className="rounded-full px-5 py-2.5 font-semibold text-brand-700 ring-1 ring-brand-200">Back to your room</Link>
      </div>
    </>
  );
}
