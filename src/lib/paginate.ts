// Splits an already-loaded list into pages for display, and builds page links that
// keep the other filters in the address.
export function paginate<T>(rows: T[], pageParam: unknown, size = 25) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const asked = typeof pageParam === "string" && /^\d{1,4}$/.test(pageParam) ? Number(pageParam) : 1;
  const page = Math.min(Math.max(1, asked), pages);
  return { rows: rows.slice((page - 1) * size, page * size), page, pages, total: rows.length };
}

export function pageHref(path: string, params: Record<string, string | string[] | undefined>, page: number) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (k === "page" || k === "ok" || k === "error" || v === undefined) continue;
    for (const one of Array.isArray(v) ? v : [v]) q.append(k, one);
  }
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
