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
  messages: { label: "Messages and Safety", detail: "Message inbox, message reports, problem reports, reviews" },
  enquiries: { label: "Enquiries", detail: "Contact form and Message us" },
  privacy: { label: "Privacy", detail: "Account deletion requests" },
  campuses: { label: "Campuses and Supply", detail: "Campus list and supply by town" },
  tech: { label: "Tech and Security", detail: "Error log and security monitor" },
  careers: { label: "Careers", detail: "Job posts and job applications (CVs)" },
  marketing: { label: "Ads and Partners", detail: "Ad spaces, ads, partner links and their counts" },
};

// Ready-made sets of jobs for common team levels (D-057). An admin can still tick
// individual jobs afterwards.
export const JOB_PRESETS: Record<string, { label: string; detail: string; jobs: Permission[] }> = {
  it: { label: "IT Support", detail: "Error log and security monitor only", jobs: ["tech"] },
  support: { label: "Support", detail: "Messages, safety, enquiries and privacy requests", jobs: ["messages", "enquiries", "privacy"] },
  operations: { label: "Operations", detail: "Hosts, rooms, students, campuses and supply", jobs: ["hosts", "listings", "students", "campuses"] },
  finance: { label: "Finance", detail: "Bookings and money", jobs: ["money"] },
  hiring: { label: "Hiring", detail: "Job posts and applications", jobs: ["careers"] },
  marketing: { label: "Marketing", detail: "Ad spaces and partner links", jobs: ["marketing"] },
};

/** A plain-English level for the team list: Owner, Admin, a preset name, or Staff. */
export function teamLevel(roles: readonly Role[], jobs: readonly string[]): string | null {
  if (roles.includes("owner")) return "Owner";
  if (roles.includes("admin")) return "Admin";
  if (!roles.includes("staff")) return null;
  const set = [...jobs].sort().join(",");
  const preset = Object.values(JOB_PRESETS).find((p) => [...p.jobs].sort().join(",") === set);
  return preset ? preset.label : "Staff";
}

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
