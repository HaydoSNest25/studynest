import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listOpenReports } from "@/modules/messaging/messaging";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../../ui";
import { decideReport } from "../actions";
import { BrandLoader } from "@/components/brand-loader";

export default function ReportsPage(props: PageProps<"/admin/messages/reports">) {
  return (
    <AdminPage title="Reported messages" actions={<Link href="/admin/messages" className="text-sm text-brand-700 underline">All messages</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Reports {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Reports({ searchParams }: PageProps<"/admin/messages/reports">) {
  await requireUser({ roles: ["staff", "admin"] });
  const rows = await listOpenReports(getDb());
  return (
    <>
      <Notice searchParams={await searchParams} />
      <p className="mb-6 text-zinc-600">
        Hiding a message removes it for everyone in the conversation. It stays on record for the team. Dismissing leaves
        it as it is. Either way the report closes and is logged.
      </p>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-surface p-6 text-center text-zinc-600">No reports to review.</p>
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => (
            <li key={r.id} className="rounded-xl border border-zinc-200 bg-surface p-5">
              <p className="mb-2 text-sm text-zinc-500">
                Reported by {r.reporterName ?? "a deleted account"} · {sydney(r.createdAt)} ·{" "}
                <Badge tone={r.kind === "support" ? "grey" : "amber"}>{r.kind === "support" ? "Team conversation" : "Student enquiry"}</Badge>
              </p>
              <p className="mb-1 text-sm font-medium text-zinc-700">Reason</p>
              <p className="mb-3 whitespace-pre-wrap text-zinc-900">{r.reason}</p>
              <p className="mb-1 text-sm font-medium text-zinc-700">Message from {r.senderName ?? "a deleted account"}</p>
              <blockquote className="mb-4 whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-zinc-800 ring-1 ring-zinc-200">{r.body}</blockquote>
              <div className="flex flex-wrap gap-2">
                <form action={decideReport}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <input type="hidden" name="decision" value="hide" />
                  <SmallButton danger>Hide message</SmallButton>
                </form>
                <form action={decideReport}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <input type="hidden" name="decision" value="dismiss" />
                  <SmallButton>Dismiss report</SmallButton>
                </form>
                {r.kind === "support" && (
                  <Link href={`/admin/messages/${r.conversationId}`} className="self-center text-sm text-brand-700 underline">
                    Open conversation
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
