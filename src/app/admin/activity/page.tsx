import { Pagination } from "@/components/pagination";
import { pageHref } from "@/lib/paginate";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listActivityPage } from "@/modules/admin/admin";
import { requireUser } from "@/modules/auth/server";
import { AdminPage, sydney } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

// Plain-English names for audit actions.
const ACTIONS: Record<string, string> = {
  "user.created": "Account created",
  "auth.signed_in": "Signed in",
  "auth.password_reset": "Password reset",
  "auth.two_factor_enabled": "Authenticator app turned on",
  "auth.two_factor_disabled": "Authenticator app turned off",
  "role.granted": "Role given",
  "role.revoked": "Role removed",
  "user.status_changed": "Account status changed",
  "enquiry.status_changed": "Enquiry status changed",
  "setting.scheduled": "Fee or rate change scheduled",
  "host.submitted": "Host sent details for review",
  "host.identity_checked": "Host photo ID checked",
  "host.approved": "Host approved",
  "host.changes_requested": "Host asked for changes",
  "host.declined": "Host declined",
  "host.identity_started": "Host started a Stripe ID check",
  "host.identity_status_changed": "Host Stripe ID check updated",
  "host.payouts_started": "Host started payout setup",
  "host.payouts_status_changed": "Host payout status changed",
  "host.payouts_ready": "Host ready to receive rent",
  "listing.created": "Listing started",
  "listing.submitted": "Listing sent for review",
  "listing.approved": "Listing approved",
  "listing.changes_requested": "Listing: changes asked for",
  "listing.rejected": "Listing not approved",
  "listing.reopened": "Approved listing edited (back to review)",
  "host.photo_changed": "Host added a profile photo",
  "host.photo_removed": "Host removed their profile photo",
  "host.photo_approved": "Host photo approved",
  "host.photo_rejected": "Host photo removed by staff",
  "background_check.recorded": "Police check recorded",
  "background_check.withdrawn": "Police check withdrawn",
  "listing.updated_live": "Live listing updated (price, dates or features)",
  "listing.duplicated": "Listing copied",
  "listing.reconfirmed": "Host confirmed listing is still accurate",
  "listing.paused": "Listing paused",
  "listing.resumed": "Listing resumed",
  "listing.archived": "Listing removed",
  "setting.changed": "Operating rule changed",
  "conversation.closed": "Conversation closed",
  "conversation.reopened": "Conversation reopened",
  "message.reported": "Message reported",
  "message.hidden": "Reported message hidden",
  "message.report_dismissed": "Message report dismissed",
};

export default function ActivityPage(props: PageProps<"/admin/activity">) {
  return (
    <AdminPage title="Activity Log">
      <Suspense fallback={<BrandLoader />}>
        <Activity {...props} />
      </Suspense>
    </AdminPage>
  );
}

function describe(details: Record<string, unknown> | null): string {
  if (!details) return "";
  return Object.entries(details)
    .filter(([k]) => k !== "via")
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(", ");
}

async function Activity({ searchParams }: PageProps<"/admin/activity">) {
  await requireUser({ roles: ["admin"] });
  const params = await searchParams;
  const { rows, page, pages, total } = await listActivityPage(getDb(), Number(typeof params.page === "string" ? params.page : 1));
  return (
    <>
      <p className="mb-4 text-sm text-zinc-600">
        Every important action, newest first ({total.toLocaleString("en-AU")} in all). Entries can&apos;t be edited or deleted, even by an administrator.
      </p>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-zinc-600">
            <tr>
              <th className="p-3 font-medium">When</th>
              <th className="p-3 font-medium">Who</th>
              <th className="p-3 font-medium">What</th>
              <th className="p-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap p-3">{sydney(r.occurredAt)}</td>
                <td className="p-3">{r.actorName ?? "System"}</td>
                <td className="p-3">{ACTIONS[r.action] ?? r.action}</td>
                <td className="p-3 text-zinc-600">{describe(r.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={pages} href={(n) => pageHref("/admin/activity", params, n)} label="Activity pages" />
    </>
  );
}
