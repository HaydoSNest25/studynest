import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createDb, type Database } from "@/db/client";
import { users } from "@/db/schema";
import { authEnv, parseEnv } from "@/lib/env";
import { createEmailSender } from "@/modules/email/send-email";
import { createAuth, type Auth } from "./auth";
import { getRoles, needsTwoFactor, type Role } from "./roles";

// Built on first use (not at import), so `next build` needs no secrets.
let instance: { auth: Auth; db: Database } | undefined;

export function getAuthSystem() {
  if (!instance) {
    const config = authEnv(parseEnv(process.env));
    const { db } = createDb(config.databaseUrl);
    instance = { db, auth: createAuth({ db, config, sendEmail: createEmailSender(config) }) };
  }
  return instance;
}

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  twoFactorEnabled: boolean;
};

/** The signed-in user for this request, re-checked against the database, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Read the request first: this marks the page as per-request, so the build
  // never tries to pre-render it (and never needs login secrets).
  const requestHeaders = await headers();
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
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled,
    roles: await getRoles(db, user.id),
  };
}

/**
 * Use at the top of every protected page and server action. Sends signed-out
 * visitors to sign in, refuses people without one of `roles`, and sends staff
 * and admins without an authenticator app to set one up.
 */
export async function requireUser(options: { roles?: Role[]; allowMissingTwoFactor?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (options.roles && !options.roles.some((r) => user.roles.includes(r))) redirect("/account?denied=1");
  if (needsTwoFactor(user.roles) && !user.twoFactorEnabled && !options.allowMissingTwoFactor) {
    redirect("/account/security?required=1");
  }
  return user;
}
