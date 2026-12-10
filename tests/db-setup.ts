// Shared setup for database tests: wipes the TEST database and re-applies every
// migration, so tests always run against exactly what production will get.
// Refuses to run unless the database name ends in "_test".
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createDb } from "@/db/client";

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error("Refusing to reset a database whose name does not end in _test");
  }
  return url;
}

export async function resetAndMigrate() {
  const url = testDatabaseUrl();
  const admin = postgres(url, { max: 1, onnotice: () => {} });
  await admin.unsafe("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await admin.end();
  const handle = createDb(url, { max: 2 });
  await migrate(handle.db, { migrationsFolder: "db/migrations" });
  return handle;
}
