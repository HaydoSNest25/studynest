import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listUsers } from "@/modules/admin/admin";
import type { Role } from "@/modules/auth/roles";
import { requireUser } from "@/modules/auth/server";
import { updateRole, updateUserStatus } from "../actions";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

const ROLES: Role[] = ["student", "host", "staff", "admin"];
const ROLE_LABELS: Record<Role, string> = { student: "Student", host: "Host", staff: "Staff", admin: "Admin" };

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <AdminPage title="Users">
      <Suspense fallback={<BrandLoader />}>
        <Users {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Users({ searchParams }: PageProps<"/admin/users">) {
  const me = await requireUser({ roles: ["admin"] });
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const pg = paginate(await listUsers(getDb(), q), params.page);
  const rows = pg.rows;
  return (
    <>
      <Notice searchParams={params} />
      <form className="mb-6 flex max-w-md gap-2" role="search">
        <label htmlFor="user-search" className="sr-only">Search by account number, name or email</label>
        <input
          id="user-search"
          name="q"
          defaultValue={q}
          placeholder="Search by account number, name or email"
          className="flex-1 rounded-md border border-zinc-300 px-3 py-2 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
        />
        <SmallButton>Search</SmallButton>
      </form>
      <div className="space-y-3">
        {rows.length === 0 && <p className="text-zinc-600">No accounts match.</p>}
        {rows.map((u) => (
          <details key={u.id} className="rounded-xl border border-zinc-200 bg-surface">
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 p-4">
              <span className="font-medium">{u.name}</span>
              <span className="text-sm text-zinc-600"><span className="font-mono">{u.accountNumber}</span> · {u.email}</span>
              <span className="flex gap-1">
                {u.roles.map((r) => <Badge key={r} tone={r === "admin" || r === "staff" ? "brand" : "grey"}>{ROLE_LABELS[r]}</Badge>)}
              </span>
              {u.status !== "active" && <Badge tone="red">{u.status === "suspended" ? "Suspended" : "Closed"}</Badge>}
              {!u.emailVerified && <Badge tone="amber">Email not confirmed</Badge>}
              <span className="ml-auto text-xs text-zinc-500">Joined {sydney(u.createdAt, false)}</span>
            </summary>
            <div className="border-t border-zinc-100 p-4 text-sm">
              <p className="mb-3 text-zinc-600">Authenticator app: {u.twoFactorEnabled ? "on" : "off"}</p>
              {u.id === me.id ? (
                <p className="text-zinc-600">This is your account. Another administrator must change its roles or status.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {ROLES.map((r) => {
                    const has = u.roles.includes(r);
                    return (
                      <form key={r} action={updateRole}>
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="role" value={r} />
                        <input type="hidden" name="action" value={has ? "revoke" : "grant"} />
                        <SmallButton danger={has}>{has ? `Remove ${ROLE_LABELS[r]}` : `Make ${ROLE_LABELS[r]}`}</SmallButton>
                      </form>
                    );
                  })}
                  <form action={updateUserStatus}>
                    <input type="hidden" name="userId" value={u.id} />
                    <input type="hidden" name="status" value={u.status === "active" ? "suspended" : "active"} />
                    <SmallButton danger={u.status === "active"}>
                      {u.status === "active" ? "Suspend and sign out" : "Reactivate"}
                    </SmallButton>
                  </form>
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/users", params, n)} label="Users pages" />
    </>
  );
}
