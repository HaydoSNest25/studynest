import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, role, userRoles, users } from "@/db/schema";

export type Role = (typeof role.enumValues)[number];

// The only roles a person can choose for themselves at sign-up.
export const accountType = z.enum(["student", "host"]);
export type AccountType = z.infer<typeof accountType>;

// Staff and admin can reach other people's data, so they must use an authenticator app.
export const PRIVILEGED_ROLES: readonly Role[] = ["staff", "admin", "owner"];

export function needsTwoFactor(roles: readonly Role[]): boolean {
  return roles.some((r) => PRIVILEGED_ROLES.includes(r));
}

export async function getRoles(db: Database, userId: string): Promise<Role[]> {
  const rows = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, userId));
  return rows.map((r) => r.role).sort();
}

/** Grants a role and records who did it. Granting a role someone already has is a no-op. */
export async function grantRole(
  db: Database,
  input: { userId: string; role: Role; grantedBy: string | null; via: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(userRoles)
      .values({ userId: input.userId, role: input.role, grantedBy: input.grantedBy })
      .onConflictDoNothing()
      .returning({ role: userRoles.role });
    if (inserted.length === 0) return;
    await tx.insert(auditLog).values({
      actorUserId: input.grantedBy,
      action: "role.granted",
      entityType: "user",
      entityId: input.userId,
      details: { role: input.role, via: input.via },
    });
  });
}

export async function revokeRole(
  db: Database,
  input: { userId: string; role: Role; revokedBy: string | null; via: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(userRoles)
      .where(and(eq(userRoles.userId, input.userId), eq(userRoles.role, input.role)))
      .returning({ role: userRoles.role });
    if (removed.length === 0) return;
    await tx.insert(auditLog).values({
      actorUserId: input.revokedBy,
      action: "role.revoked",
      entityType: "user",
      entityId: input.userId,
      details: { role: input.role, via: input.via },
    });
  });
}

export async function findUserIdByEmail(db: Database, email: string): Promise<string | null> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${email})`)
    .limit(1);
  return row?.id ?? null;
}
