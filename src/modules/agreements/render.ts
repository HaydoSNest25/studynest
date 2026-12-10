// Fills an agreement template and fingerprints the result. Pure: no server imports.
import { createHash } from "node:crypto";

export function render(template: string, values: Record<string, string>): string {
  const out = template.replace(/\{\{([a-z_]+)\}\}/g, (_, key: string) => {
    const v = values[key];
    if (v === undefined || v.trim() === "") throw new Error(`Agreement value missing: ${key}`);
    return v;
  });
  return out.trim() + "\n";
}

export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Names are compared ignoring case, extra spaces and full stops. */
export const sameName = (a: string, b: string) => {
  const norm = (s: string) => s.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return norm(a) === norm(b) && norm(a).length >= 2;
};
