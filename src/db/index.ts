import "server-only";
import { parseEnv } from "@/lib/env";
import { createDb, type Database } from "./client";

// One shared connection pool per server process, created on first use so that
// `next build` never needs database credentials.
let db: Database | undefined;

export function getDb(): Database {
  if (!db) {
    const { DATABASE_URL } = parseEnv(process.env);
    if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");
    db = createDb(DATABASE_URL).db;
  }
  return db;
}
