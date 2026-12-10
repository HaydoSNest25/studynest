// Gives an existing account a role (or takes it away), with an audit record.
// Usage: DATABASE_URL=... pnpm db:grant-role <email> <student|host|staff|admin> [grant|revoke]
// In practice this runs from the "Grant role" GitHub workflow, which is how the
// first administrator is created (no one can choose staff or admin at sign-up).
import { createDb } from "../src/db/client";
import { findUserIdByEmail, grantRole, revokeRole, type Role } from "../src/modules/auth/roles";

const ROLES: Role[] = ["student", "host", "staff", "admin"];

async function main() {
  const [email, role, action = "grant"] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (!email || !ROLES.includes(role as Role) || !["grant", "revoke"].includes(action)) {
    throw new Error("Usage: pnpm db:grant-role <email> <student|host|staff|admin> [grant|revoke]");
  }
  const { db, close } = createDb(url, { max: 1 });
  try {
    const userId = await findUserIdByEmail(db, email);
    if (!userId) throw new Error("No account uses that email. Sign up first, then run this again.");
    const via = `grant-role script${process.env.GITHUB_ACTOR ? ` (GitHub: ${process.env.GITHUB_ACTOR})` : ""}`;
    if (action === "grant") await grantRole(db, { userId, role: role as Role, grantedBy: null, via });
    else await revokeRole(db, { userId, role: role as Role, revokedBy: null, via });
    console.log(`Done: ${action} ${role}.`);
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  const err = error as Error & { cause?: Error };
  console.error("Failed:", (err.cause?.message ?? err.message ?? "unknown error").split("\n")[0]);
  process.exit(1);
});
