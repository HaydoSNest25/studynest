import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listSupportConversations, messagingCounts } from "@/modules/messaging/messaging";
import { AdminPage, Badge, sydney, Tab } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

const FILTERS = { open: "Open", unread: "Needs a reply", closed: "Closed" } as const;
type Filter = keyof typeof FILTERS;

export default function MessagesPage(props: PageProps<"/admin/messages">) {
  return (
    <AdminPage title="Messages">
      <Suspense fallback={<BrandLoader />}>
        <Inbox {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Inbox({ searchParams }: PageProps<"/admin/messages">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const filter: Filter = typeof q.show === "string" && q.show in FILTERS ? (q.show as Filter) : "open";
  const db = getDb();
  const [rows, counts] = await Promise.all([listSupportConversations(db, filter), messagingCounts(db)]);
  return (
    <>
      <p className="mb-4 text-zinc-600">
        Messages from hosts to the StudyNest team. Conversations between students and hosts stay private unless someone
        reports a message.
      </p>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <Tab key={f} href={`/admin/messages?show=${f}`} active={f === filter}>
            {FILTERS[f]}
            {f === "unread" && counts.unreadSupport > 0 ? ` (${counts.unreadSupport})` : ""}
          </Tab>
        ))}
        <Link href="/admin/messages/reports" className="ml-auto text-sm font-medium text-brand-700 hover:underline">
          Reported messages{counts.openReports ? ` (${counts.openReports})` : ""}
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-surface p-6 text-center text-zinc-600">
          {filter === "unread" ? "All caught up. Nothing needs a reply." : "No conversations here."}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300">
              <Link href={`/admin/messages/${c.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-zinc-50">
                <span className="min-w-0">
                  <span className={`block truncate ${c.unread ? "font-semibold" : ""}`}>{c.subject}</span>
                  <span className="text-sm text-zinc-500">
                    {c.memberName ?? "Deleted account"} · {sydney(c.lastMessageAt)}
                  </span>
                </span>
                {c.unread > 0 && <Badge tone="amber">{c.unread} new</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
