"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { resolveError } from "@/modules/monitoring/errors";

export async function resolveErrorAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  await resolveError(getDb(), me, Number(form.get("id")));
  redirect("/admin/errors?ok=1");
}
