import "server-only";
import { hasPermission, type Permission } from "@/modules/security/permissions";
import { recordSecurityEvent } from "@/modules/security/events";
import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Database } from "@/db/client";
import { getDb } from "@/db";
import { twoFactors, users } from "@/db/schema";
import { authEnv, parseEnv } from "@/lib/env";
import { createEmailSender } from "@/modules/email/send-email";
import { smsSender } from "@/modules/sms/server";
import { createAuth, type Auth } from "./auth";
import { getRoles, needsTwoFactor, type Role } from "./roles";

// Built on first use (not at import), so `next build` needs no secrets.
let instance: { auth: Auth; db: Database } | undefined;

export function getAuthSystem() {
  if (!instance) {
    const config = authEnv(parseEnv(process.env));
    const db = getDb();
    instance = { db, auth: createAuth({ db, config, sendEmail: createEmailSender(config), sendSms: smsSender() }) };
  }
  return instance;
}

/**
 * The request headers, with the cookies as they stand now. Some account changes (turning a
 * sign-in step on or off) swap the session for a fresh one inside a server action; the page
 * re-rendered after that action must read the new session cookie, not the one the browser sent.
 */
export async function sessionHeaders(): Promise<Headers> {
  const current = new Headers(await headers());
  const jar = (await cookies()).toString();
  if (jar) current.set("cookie", jar);
  else current.delete("cookie");
  return current;
}

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  twoFactorEnabled: boolean;
  /** Has a confirmed authenticator app. Staff and admins must (D-030): email or text codes aren't enough for them. */
  hasAuthenticator: boolean;
};

/** The signed-in user for this request, re-checked against the database, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Read the request first: this marks the page as per-request, so the build
  // never tries to pre-render it (and never needs login secrets).
  const requestHeaders = await sessionHeaders();
  const { auth, db } = getAuthSystem();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      twoFactorEnabled: users.twoFactorEnabled,
    })
    .from(users)
    .where(eq(users.id, session.user.id));
  if (!user || user.status !== "active") return null;
  const [app] = await db
    .select({ id: twoFactors.id })
    .from(twoFactors)
    .where(and(eq(twoFactors.userId, user.id), eq(twoFactors.verified, true)))
    .limit(1);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled,
    hasAuthenticator: user.twoFactorEnabled && Boolean(app),
    roles: await getRoles(db, user.id),
  };
}

/**
 * Use at the top of every protected page and server action. Sends signed-out
 * visitors to sign in, refuses people without one of `roles`, and sends staff
 * and admins without an authenticator app to set one up.
 */
/**
 * A staff page or action: admins always pass; staff need the job ticked for them (D-047).
 * Refusals are recorded in the security monitor.
 */
export async function requireStaff(permission: Permission) {
  const user = await requireUser({ roles: ["staff", "admin"] });
  const { db } = getAuthSystem();
  if (await hasPermission(db, user, permission)) return user;
  await recordSecurityEvent(db, { type: "permission_denied", userId: user.id, path: permission });
  redirect(`/admin?denied=${permission}`);
}

export async function requireUser(options: { roles?: Role[]; allowMissingTwoFactor?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (options.roles && !options.roles.some((r) => user.roles.includes(r))) redirect("/account?denied=1");
  if (needsTwoFactor(user.roles) && !user.hasAuthenticator && !options.allowMissingTwoFactor) {
    redirect("/account/security?required=1");
  }
  return user;
}
