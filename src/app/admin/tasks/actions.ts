"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { staffTaskEmail } from "@/modules/email/templates";
import { siteConfig } from "@/lib/site";
import { createTask, reassignTask, setTaskStatus, TaskError } from "@/modules/staff-tasks/tasks";

// Only paths inside the staff console can be returned to.
function safeBack(raw: FormDataEntryValue | null) {
  const v = typeof raw === "string" ? raw : "";
  return v.startsWith("/admin") && !v.startsWith("//") ? v.split("?")[0]! : "/admin/tasks";
}

function back(path: string, outcome: { ok?: string; error?: string }): never {
  const params = new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" });
  redirect(`${path}?${params}#tasks`);
}

async function attempt(path: string, ok: string, fn: () => Promise<unknown>): Promise<never> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof TaskError) back(path, { error: error.message });
    if (error instanceof z.ZodError) back(path, { error: error.issues[0]?.message ?? "Check the task details." });
    throw error;
  }
  back(path, { ok });
}

export async function createTaskAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const path = safeBack(form.get("back"));
  await attempt(path, "Task assigned.", () =>
    createTask(getDb(), me, {
      kind: (form.get("kind") as never) ?? "manual",
      refId: String(form.get("refId") ?? ""),
      title: String(form.get("title") ?? ""),
      note: String(form.get("note") ?? ""),
      assigneeId: String(form.get("assigneeId") ?? ""),
      dueOn: String(form.get("dueOn") ?? ""),
    }, async (to, task) => {
      const send = emailSender("Task email not sent");
      if (!send) return;
      await send(staffTaskEmail(to.email, to.name, me.name, task.title, new URL("/admin/tasks", siteConfig().url).toString()));
    }),
  );
}

export async function taskStatusAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const path = safeBack(form.get("back"));
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const status = z.enum(["open", "done"]).parse(form.get("status"));
  await attempt(path, status === "done" ? "Task done." : "Task reopened.", () => setTaskStatus(getDb(), me, id, status));
}

export async function reassignTaskAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const path = safeBack(form.get("back"));
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const assigneeId = z.string().min(1).parse(form.get("assigneeId"));
  await attempt(path, "Task handed over.", () => reassignTask(getDb(), me, id, assigneeId));
}
