"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { setSaved } from "@/modules/search/search";

// Save or unsave a room, then go back where the student was (only our own pages).
export async function toggleSavedRoom(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = Number(form.get("listingId"));
  const save = form.get("save") === "1";
  const back = String(form.get("back") ?? "/rooms");
  const safeBack = /^\/(rooms|student\/saved)(\/\d+)?(\?[\w=&%.\-+]*)?$/.test(back) ? back : "/rooms";
  if (Number.isSafeInteger(id) && id > 0) await setSaved(getDb(), me.id, id, save);
  redirect(safeBack);
}
