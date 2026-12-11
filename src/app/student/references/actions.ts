"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { setReferenceSharing } from "@/modules/stays/references";
import { StayError } from "@/modules/stays/stays";

export async function referenceSharingAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const on = form.get("share") === "on";
  try {
    await setReferenceSharing(getDb(), me.id, Number(form.get("referenceId")), on);
  } catch (error) {
    if (error instanceof StayError) redirect(`/student/references?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect(`/student/references?${on ? "shared=1" : "unshared=1"}`);
}
