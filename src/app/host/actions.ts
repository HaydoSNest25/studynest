"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { teamNotifier } from "@/modules/email/server";
import { hostSubmittedEmail } from "@/modules/email/templates";
import { getHostOnboarding, HostError, saveSection, SECTIONS, submitForReview, type FieldErrors, type Section } from "@/modules/hosts/onboarding";

// Every action re-checks that the signed-in person is a host.

export type SectionFormState = { error: string; fieldErrors?: FieldErrors; values: Record<string, string>; attempt: number } | null;

export async function saveHostSection(section: Section, previous: SectionFormState, form: FormData): Promise<SectionFormState> {
  const me = await requireUser({ roles: ["host"] });
  if (!SECTIONS.includes(section)) throw new Error("Unknown section");
  // "then" says which button was pressed: carry on to the next section, or go back to the overview.
  const then = form.get("then") === "continue" ? "continue" : "exit";
  const raw = Object.fromEntries(
    [...form.entries()].filter(([k]) => !k.startsWith("$") && k !== "then").map(([k, v]) => [k, String(v)]),
  );
  const result = await saveSection(getDb(), me.id, section, raw);
  if (!result.ok) {
    // Send the answers back so nothing typed is lost when the form shows errors.
    return { error: result.error, fieldErrors: result.fieldErrors, values: raw, attempt: (previous?.attempt ?? 0) + 1 };
  }
  // Saving "Permission to host" leads on to its documents (D-016), until they're sent.
  if (section === "permission" && then === "continue") {
    const state = await getHostOnboarding(getDb(), me.id);
    if (!state.sections.permission) redirect("/host/permission?saved=1#documents");
  }
  const next = SECTIONS[SECTIONS.indexOf(section) + 1];
  if (then === "continue" && next) redirect(`/host/${next}`);
  redirect(`/host?saved=${section}`);
}

export async function submitHostApplication() {
  const me = await requireUser({ roles: ["host"] });
  const db = getDb();
  try {
    await submitForReview(db, me.id);
  } catch (error) {
    if (error instanceof HostError) redirect(`/host?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  const team = teamNotifier("New-host email not sent");
  if (team) {
    const { host } = await getHostOnboarding(db, me.id);
    const reviewUrl = new URL(`/admin/hosts/${encodeURIComponent(me.id)}`, siteConfig().url).toString();
    await team.send(hostSubmittedEmail(team.to, me.name, host?.town ?? "unknown town", reviewUrl)).catch((error: unknown) => {
      console.error("New-host email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  redirect("/host?sent=1");
}
