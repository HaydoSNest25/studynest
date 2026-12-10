import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listingStatus } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { listListings, reconfirmState } from "@/modules/listings/listings";
import { LISTING_STATUS } from "../../host/labels";
import { AdminPage, Badge, sydney, Tab } from "../ui";

const TABS = listingStatus.enumValues.filter((s) => s !== "archived");

export default function ListingsPage({ searchParams }: PageProps<"/admin/listings">) {
  return (
    <AdminPage title="Listings">
      <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
        <List searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function List({ searchParams }: Pick<PageProps<"/admin/listings">, "searchParams">) {
  await requireUser({ roles: ["staff", "admin"] });
  const raw = (await searchParams).status;
  const status = TABS.find((s) => s === raw);
  const rows = await listListings(getDb(), status);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Tab href="/admin/listings" active={!status}>All</Tab>
        {TABS.map((s) => (
          <Tab key={s} href={`/admin/listings?status=${s}`} active={status === s}>{LISTING_STATUS[s].label}</Tab>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No listings here.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-surface">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/admin/listings/${l.id}`} className="flex flex-col gap-1 p-4 hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4">
                <span className="flex w-32 flex-none flex-col items-start gap-1">
                  <Badge tone={LISTING_STATUS[l.status].tone}>{LISTING_STATUS[l.status].label}</Badge>
                  {reconfirmState(l) === "overdue" && <Badge tone="amber">Yearly check overdue</Badge>}
                </span>
                <span className="flex-1">
                  <span className="font-medium">{l.title || "Untitled listing"}</span>{" "}
                  <span className="text-zinc-500">
                    · {l.hostName} · {[l.suburb, l.town].filter(Boolean).join(", ") || "No town"}
                    {l.weeklyPriceCents ? ` · ${formatAud(l.weeklyPriceCents)}/wk` : ""}
                  </span>
                </span>
                <span className="flex-none text-sm text-zinc-500">
                  {l.submittedAt ? `Sent ${sydney(l.submittedAt)}` : `Updated ${sydney(l.updatedAt)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
