import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { adminSearch, readQuery, resultLinks } from "@/modules/admin/search";
import { requireUser } from "@/modules/auth/server";
import { AdminPage } from "../ui";

export default function SearchPage(props: PageProps<"/admin/search">) {
  return (
    <AdminPage title="Search">
      <Suspense fallback={<p className="text-zinc-600">Searching…</p>}>
        <Results {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Results({ searchParams }: PageProps<"/admin/search">) {
  await requireUser({ roles: ["staff", "admin"] });
  const raw = (await searchParams).q;
  const q = readQuery(typeof raw === "string" ? raw : "");
  if (q.text.length < 2) {
    return <p className="text-zinc-600">Type at least two characters in the search box above. You can search by account number (AC-1234567), name, email, booking reference (SN-BK-00012), receipt number (SN-000123), room title or town.</p>;
  }
  const links = resultLinks(await adminSearch(getDb(), q.text), formatAud);
  return (
    <div>
      <p className="mb-4 text-sm text-zinc-600" role="status">
        {links.length === 0 ? `Nothing found for “${q.text}”.` : `${links.length} result${links.length === 1 ? "" : "s"} for “${q.text}”.`}
      </p>
      {links.length > 0 && (
        <ul className="space-y-3">
          {links.map((l, i) => (
            <li key={`${l.kind}-${l.href}`} className="animate-rise overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300" style={{ ["--i" as string]: Math.min(i, 10) }}>
              <Link href={l.href} className="flex items-center gap-4 px-5 py-3 hover:bg-zinc-50">
                <span className="w-20 shrink-0 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{l.kind}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-zinc-900">{l.label}</span>
                  <span className="block truncate text-sm text-zinc-600">{l.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
