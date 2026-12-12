import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listUsers, ownerCount } from "@/modules/admin/admin";
import type { Role } from "@/modules/auth/roles";
import { requireUser } from "@/modules/auth/server";
import { applyJobPreset, claimOwnershipAction, updateRole, updateStaffPermissions, updateUserStatus } from "../actions";
import { inArray } from "drizzle-orm";
import { staffPermissions } from "@/db/schema";
import { JOB_PRESETS, PERMISSION_INFO, PERMISSIONS, teamLevel } from "@/modules/security/permissions";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

const ROLES: Role[] = ["student", "host", "staff", "admin", "owner"];
const ROLE_LABELS: Record<Role, string> = { student: "Student", host: "Host", staff: "Staff", admin: "Admin", owner: "Owner" };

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
  const owners = await ownerCount(getDb());
  const iAmOwner = me.roles.includes("owner");
  const rows = pg.rows;
  const permRows = rows.length
    ? await getDb().select().from(staffPermissions).where(inArray(staffPermissions.userId, rows.map((r) => r.id)))
    : [];
  const perms = new Map<string, string[]>();
  for (const r of permRows) perms.set(r.userId, [...(perms.get(r.userId) ?? []), r.permission]);
  return (
    <>
      <Notice searchParams={params} />
      {owners === 0 && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">StudyNest has no owner yet.</p>
          <p className="mt-1">The owner is the only person who can make or remove admins, and admins can&apos;t change the owner&apos;s account. The first admin to claim it becomes the owner; after that, only an owner can add another.</p>
          <form action={claimOwnershipAction} className="mt-3"><SmallButton>Make Me the Owner</SmallButton></form>
        </div>
      )}
      <details className="mb-6 rounded-xl border border-zinc-200 bg-surface p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Team levels explained</summary>
        <ul className="mt-3 space-y-1.5 text-zinc-700">
          <li><strong>Owner:</strong> everything an admin can do, plus making or removing admins and owners. Admins can&apos;t change an owner.</li>
          <li><strong>Admin:</strong> every staff job, plus accounts and roles, fees and rates, agreement wording and the activity log.</li>
          {Object.values(JOB_PRESETS).map((p) => <li key={p.label}><strong>{p.label}:</strong> staff with {p.detail.toLowerCase()}.</li>)}
          <li><strong>Staff:</strong> any other mix of jobs you tick.</li>
        </ul>
      </details>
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
                {teamLevel(u.roles, perms.get(u.id) ?? []) && <Badge tone="brand">{teamLevel(u.roles, perms.get(u.id) ?? [])}</Badge>}
                {u.roles.filter((r) => r === "student" || r === "host").map((r) => <Badge key={r}>{ROLE_LABELS[r]}</Badge>)}
              </span>
              {u.status !== "active" && <Badge tone="red">{u.status === "suspended" ? "Suspended" : "Closed"}</Badge>}
              {!u.emailVerified && <Badge tone="amber">Email not confirmed</Badge>}
              <span className="ml-auto text-xs text-zinc-500">Joined {sydney(u.createdAt, false)}</span>
            </summary>
            <div className="border-t border-zinc-100 p-4 text-sm">
              <p className="mb-3 text-zinc-600">Authenticator app: {u.twoFactorEnabled ? "on" : "off"}</p>
              {u.roles.includes("staff") && !u.roles.includes("admin") && u.id !== me.id && (
                <form action={updateStaffPermissions} className="mb-4 rounded-xl bg-zinc-50 p-4">
                  <input type="hidden" name="userId" value={u.id} />
                  <fieldset>
                    <legend className="mb-2 font-semibold">Jobs this staff member can do</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {PERMISSIONS.map((p) => (
                        <label key={p} className="flex items-start gap-2">
                          <input type="checkbox" name="permission" value={p} defaultChecked={(perms.get(u.id) ?? []).includes(p)} className="mt-0.5 size-4" />
                          <span><span className="font-medium">{PERMISSION_INFO[p].label}</span><span className="block text-xs text-zinc-600">{PERMISSION_INFO[p].detail}</span></span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="mt-3"><SmallButton>Save Jobs</SmallButton></div>
                  <p className="mt-2 text-xs text-zinc-600">Users, roles, fees and rates, and the activity log are for admins only.</p>
                </form>
              )}
              {u.roles.includes("staff") && !u.roles.includes("admin") && u.id !== me.id && (
                <div className="mb-4">
                  <p className="mb-2 font-semibold">Or set a ready-made level</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(JOB_PRESETS).map(([key, p]) => (
                      <form key={key} action={applyJobPreset}>
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="preset" value={key} />
                        <SmallButton>{p.label}</SmallButton>
                      </form>
                    ))}
                  </div>
                </div>
              )}
              {u.id === me.id ? (
                <p className="text-zinc-600">This is your account. Another administrator must change its roles or status.</p>
              ) : u.roles.includes("owner") && !iAmOwner ? (
                <p className="text-zinc-600">This is an owner&apos;s account. Only another owner can change it.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {ROLES.filter((r) => iAmOwner || (r !== "admin" && r !== "owner")).map((r) => {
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
                      {u.status === "active" ? "Suspend and Sign Out" : "Reactivate"}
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
