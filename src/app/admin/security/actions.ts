"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { blockIp, unblockIp } from "@/modules/security/events";

const blockForm = z.object({
  ip: z.string().trim().min(3).max(64),
  reason: z.string().trim().min(1).max(300),
  days: z.enum(["1", "7", "30", "forever"]),
});

export async function blockIpAction(form: FormData) {
  const me = await requireStaff("tech");
  const parsed = blockForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/admin/security?error=Enter+the+address+and+a+reason.");
  try {
    await blockIp(getDb(), me.id, parsed.data.ip, parsed.data.reason, parsed.data.days === "forever" ? null : Number(parsed.data.days));
  } catch (e) {
    redirect(`/admin/security?error=${encodeURIComponent(e instanceof Error ? e.message : "Couldn't block that address.")}`);
  }
  redirect("/admin/security?ok=Address+blocked.");
}

export async function unblockIpAction(form: FormData) {
  const me = await requireStaff("tech");
  await unblockIp(getDb(), me.id, z.string().min(3).max(64).parse(form.get("ip")));
  redirect("/admin/security?ok=Address+unblocked.");
}
