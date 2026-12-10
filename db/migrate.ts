// Applies any pending migrations in db/migrations, in order, inside transactions.
// Usage: DATABASE_URL=... pnpm db:migrate   (in production this runs from the
// "Migrate database" GitHub workflow, so the secret never leaves GitHub).
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "../src/db/client";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }
  const { db, close } = createDb(url, { max: 1 });
  try {
    await migrate(db, { migrationsFolder: "db/migrations" });
    console.log("Database is up to date.");
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  // Print the message only: a full error object can include the connection string.
  // Postgres error messages never contain the password.
  const err = error as Error & { cause?: Error };
  const reason = err.cause?.message ?? (error instanceof Error ? error.message : "unknown error");
  console.error("Migration failed:", reason.split("\n")[0]);
  process.exit(1);
});
