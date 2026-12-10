import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import { parseEnv } from "@/lib/env";

// Where listing photos are kept. Always private: photos are only ever sent to a
// browser by our own route after an access check (src/app/api/listing-photos).
// Vercel Blob during the preview (D-009); an S3 version goes here at launch.

export type StoredFile = { stream: ReadableStream<Uint8Array>; contentType: string; etag?: string };

export interface PhotoStore {
  kind: "vercel-blob" | "local-disk";
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string, ifNoneMatch?: string): Promise<StoredFile | "not-modified" | null>;
  remove(key: string): Promise<void>;
}

function vercelBlob(): PhotoStore {
  return {
    kind: "vercel-blob",
    async put(key, bytes, contentType) {
      await put(key, Buffer.from(bytes), { access: "private", contentType, addRandomSuffix: false, allowOverwrite: false });
    },
    async get(key, ifNoneMatch) {
      const result = await get(key, { access: "private", ifNoneMatch });
      if (!result) return null;
      if (result.statusCode === 304) return "not-modified";
      if (result.statusCode !== 200 || !result.stream) return null;
      return { stream: result.stream, contentType: result.blob.contentType, etag: result.blob.etag };
    },
    async remove(key) {
      await del(key);
    },
  };
}

// Developer machines and tests only: files in .data/photos (git-ignored).
export function localDisk(root = path.join(process.cwd(), ".data", "photos")): PhotoStore {
  const file = (key: string) => {
    const full = path.resolve(root, key);
    if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error("Bad photo key");
    return full;
  };
  return {
    kind: "local-disk",
    async put(key, bytes) {
      await mkdir(path.dirname(file(key)), { recursive: true });
      await writeFile(file(key), bytes, { flag: "wx" });
    },
    async get(key) {
      try {
        const bytes = await readFile(file(key));
        const ext = path.extname(key).toLowerCase();
        const contentType = ext === ".pdf" ? "application/pdf" : ext === ".png" ? "image/png" : "image/jpeg";
        return { stream: new Blob([bytes]).stream(), contentType };
      } catch {
        return null;
      }
    },
    async remove(key) {
      await rm(file(key), { force: true });
    },
  };
}

/** The configured store, or null when photo storage isn't set up for this deployment. */
export function photoStore(): PhotoStore | null {
  const env = parseEnv(process.env);
  if (env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN) return vercelBlob();
  const host = env.BETTER_AUTH_URL ? new URL(env.BETTER_AUTH_URL).hostname : "localhost";
  if (host === "localhost" || host === "127.0.0.1") return localDisk();
  return null;
}
