"use server";
// Bond and security deposit records (D-075). StudyNest never holds the money.
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { BondError, bondLodgedSchema, bondPaidSchema, bondReleasedSchema, recordBondLodged, recordBondPaid, recordBondReleased } from "@/modules/bookings/bonds";
import type { ZodType } from "zod";
import type { Role } from "@/modules/auth/roles";

async function run<T>(form: FormData, schema: ZodType<T>, act: (viewer: { id: string; roles: readonly Role[] }, input: T) => Promise<void>, done: string) {
  const me = await getCurrentUser();
  const id = String(form.get("bookingId") ?? "");
  const back = (q: string): never => redirect(`/bookings/${encodeURIComponent(id)}?${q}#bond`);
  if (!me) return redirect("/sign-in");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  try {
    await act(me, parsed.data);
  } catch (error) {
    if (error instanceof BondError) return back(`error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  back(`${done}=1`);
}

export async function bondPaidAction(form: FormData) {
  await run(form, bondPaidSchema, (me, input) => recordBondPaid(getDb(), me, input), "bondPaid");
}

export async function bondLodgedAction(form: FormData) {
  await run(form, bondLodgedSchema, (me, input) => recordBondLodged(getDb(), me, input), "bondLodged");
}

export async function bondReleasedAction(form: FormData) {
  await run(form, bondReleasedSchema, (me, input) => recordBondReleased(getDb(), me, input), "bondReleased");
}
