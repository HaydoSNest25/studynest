// Speed and safety net (D-036): code that runs in the browser must never pull in the
// database layer. One stray import once shipped the whole database schema to every
// visitor's phone. This follows each browser file's imports and fails if any reaches
// the database code. Server actions are fine: the browser only gets a reference to them.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const FORBIDDEN = /^(@\/db(\/|$)|drizzle-orm|postgres$|server-only$)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx", ""]) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext;
  return null;
}

/** Runtime imports only: `import type` and `export type` lines are erased before the browser sees them. */
function imports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?from\s+)?["']([^"']+)["']/gm)].map((m) => m[1]!);
}

function badChain(start: string): string[] | null {
  const seen = new Set<string>();
  const stack: { file: string; chain: string[] }[] = [{ file: start, chain: [path.relative(SRC, start)] }];
  while (stack.length) {
    const { file, chain } = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (chain.length > 1 && /^\s*["']use server["']/.test(readFileSync(file, "utf8"))) continue;
    for (const spec of imports(file)) {
      if (FORBIDDEN.test(spec)) return [...chain, spec];
      const next = resolve(spec, file);
      if (next) stack.push({ file: next, chain: [...chain, path.relative(SRC, next)] });
    }
  }
  return null;
}

const clientFiles = walk(SRC).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.") && /^\s*["']use client["']/.test(readFileSync(f, "utf8")));

describe("browser code stays light", () => {
  it("finds the browser files", () => expect(clientFiles.length).toBeGreaterThan(20));
  it.each(clientFiles.map((f) => [path.relative(SRC, f), f]))("%s never imports database code", (_name, file) => {
    expect(badChain(file)).toBeNull();
  });
});
