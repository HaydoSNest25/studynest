import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDb>["db"];

// One connection pool per process. `max` stays small: serverless and the free
// database tier both limit connections. Idle connections are dropped after 20s
// so a paused server never reuses a socket the database has already closed
// (seen as CONNECT_TIMEOUT when the free database wakes up).
export function createDb(url: string, options: { max?: number } = {}) {
  const sql = postgres(url, {
    max: options.max ?? 5,
    prepare: false,
    idle_timeout: 20,
    max_lifetime: 60 * 10,
    connect_timeout: 15,
  });
  return { db: drizzle(sql, { schema }), close: () => sql.end() };
}
