import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDb>["db"];

// One connection pool per process. `max` stays small: serverless and the free
// database tier both limit connections.
export function createDb(url: string, options: { max?: number } = {}) {
  const sql = postgres(url, { max: options.max ?? 5, prepare: false });
  return { db: drizzle(sql, { schema }), close: () => sql.end() };
}
