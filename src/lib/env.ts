import { z } from "zod";

// All configuration comes from environment variables and is validated at startup,
// so a missing or malformed secret fails loudly instead of misbehaving later.
// Add new variables here and to .env.example together.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url().optional(), // required once pages read the database (milestone 3)
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  return result.data;
}
