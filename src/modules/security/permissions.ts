// Who on the team can do which jobs (D-047). Admins can do everything; staff only
// what an admin has ticked. Checked on every staff page and every staff action.
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, staffPermission, staffPermissions } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";

export type Permission = (typeof staffPermission.enumValues)[number];
export const PERMISSIONS = staffPermission.enumValues;

export const PERMISSION_INFO: Record<Permission, { label: string; detail: string }> = {
  hosts: { label: "Hosts", detail: "Host applications, ID, proof of right to host, police checks, host photos" },
  listings: { label: "Rooms", detail: "Approve rooms, spot checks, room reports" },
  students: { label: "Students", detail: "Student checks and proof of income" },
  money: { label: "Money", detail: "Bookings, police check fees, ledger corrections, fee changes, payment watch" },
  messages: { label: "Messages and safety", detail: "Message inbox, message reports, problem reports, reviews" },
  enquiries: { label: "Enquiries", detail: "Contact form and Message us" },
  privacy: { label: "Privacy", detail: "Account deletion requests" },
  campuses: { label: "Campuses and supply", detail: "Campus list and supply by town" },
  tech: { label: "Tech and security", detail: "Error log and security monitor" },
  careers: { label: "Careers", detail: "Job posts and job applications (CVs)" },
};

type Who = { id: string; roles: readonly Role[] };

export async function permissionsFor(db: Pick<Database, "select">, userId: string): Promise<Permission[]> {
  const rows = await db.select({ p: staffPermissions.permission }).from(staffPermissions).where(eq(staffPermissions.userId, userId));
  return rows.map((r) => r.p);
}

export async function hasPermission(db: Pick<Database, "select">, user: Who, permission: Permission): Promise<boolean> {
  if (user.roles.includes("admin")) return true;
  if (!user.roles.includes("staff")) return false;
  const [row] = await db
    .select({ p: staffPermissions.permission })
    .from(staffPermissions)
    .where(and(eq(staffPermissions.userId, user.id), eq(staffPermissions.permission, permission)));
  return !!row;
}

/** Everything a person can do (all of it for admins), for menus. */
export async function allowedPermissions(db: Pick<Database, "select">, user: Who): Promise<Set<Permission>> {
  if (user.roles.includes("admin")) return new Set(PERMISSIONS);
  if (!user.roles.includes("staff")) return new Set();
  return new Set(await permissionsFor(db, user.id));
}

/** Replaces a staff member's jobs. Admin only; recorded in the activity log. */
export async function setPermissions(db: Database, admin: Who, userId: string, wanted: string[]) {
  if (!admin.roles.includes("admin")) throw new Error("Only an admin can change what staff can do.");
  const next = PERMISSIONS.filter((p) => wanted.includes(p));
  await db.transaction(async (tx) => {
    await tx.delete(staffPermissions).where(eq(staffPermissions.userId, userId));
    if (next.length) await tx.insert(staffPermissions).values(next.map((permission) => ({ userId, permission, grantedBy: admin.id })));
    await tx.insert(auditLog).values({ actorUserId: admin.id, action: "staff.permissions_changed", entityType: "user", entityId: userId, details: { permissions: next.join(", ") || "none" } });
  });
  return next;
}
