// Staff tasks (D-057): assign a piece of work to a team member, linked to a record
// or written by hand. Anyone on the team can create and assign tasks; the assignee
// must be able to open the linked record. Assignees are emailed.
import { and, asc, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, staffPermissions, staffTaskKind, staffTasks, userRoles, users } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import type { Permission } from "@/modules/security/permissions";

export type TaskKind = (typeof staffTaskKind.enumValues)[number];
export class TaskError extends Error {}

// What each linked kind needs and where it opens.
export const TASK_KIND: Record<TaskKind, { label: string; need: Permission | null; href: (ref: string) => string | null }> = {
  manual: { label: "Task", need: null, href: () => null },
  enquiry: { label: "Enquiry", need: "enquiries", href: (r) => `/admin/enquiries/${r}` },
  host: { label: "Host", need: "hosts", href: (r) => `/admin/hosts/${r}` },
  listing: { label: "Room", need: "listings", href: (r) => `/admin/listings/${r}` },
  student: { label: "Student", need: "students", href: (r) => `/admin/students/${r}` },
  message: { label: "Conversation", need: "messages", href: (r) => `/admin/messages/${r}` },
  job_application: { label: "Job application", need: "careers", href: (r) => `/admin/careers/applications/${r}` },
};

export const taskSchema = z.object({
  kind: z.enum(staffTaskKind.enumValues).default("manual"),
  refId: z.string().trim().max(100).optional().transform((v) => v || null),
  title: z.string().trim().min(3, "Give the task a short title.").max(140),
  note: z.string().trim().max(2000).optional().transform((v) => v || null),
  assigneeId: z.string().trim().min(1, "Choose who it's for."),
  dueOn: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose a valid date."),
});
export type TaskInput = z.input<typeof taskSchema>;

type Who = { id: string; roles: readonly Role[] };

/** Team members (staff, admins, owners) who could take a task of this kind. */
export async function assignableStaff(db: Pick<Database, "select">, kind: TaskKind) {
  const need = TASK_KIND[kind].need;
  const rows = await db
    .select({ id: users.id, name: users.name, role: userRoles.role })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(and(inArray(userRoles.role, ["staff", "admin"]), eq(users.status, "active")))
    .orderBy(asc(users.name));
  const byId = new Map<string, { id: string; name: string; admin: boolean }>();
  for (const r of rows) {
    const cur = byId.get(r.id) ?? { id: r.id, name: r.name, admin: false };
    if (r.role === "admin") cur.admin = true;
    byId.set(r.id, cur);
  }
  let people = [...byId.values()];
  if (need) {
    const ok = await db.select({ userId: staffPermissions.userId }).from(staffPermissions).where(eq(staffPermissions.permission, need));
    const allowed = new Set(ok.map((r) => r.userId));
    people = people.filter((p) => p.admin || allowed.has(p.id));
  }
  return people.map(({ id, name }) => ({ id, name }));
}

export async function createTask(
  db: Database,
  actor: Who,
  raw: TaskInput,
  notify?: (to: { email: string; name: string }, task: { id: number; title: string; href: string | null }) => Promise<void>,
) {
  const input = taskSchema.parse(raw);
  if (input.kind !== "manual" && !input.refId) throw new TaskError("This task isn't linked to anything.");
  const allowed = await assignableStaff(db, input.kind);
  if (!allowed.some((p) => p.id === input.assigneeId)) {
    throw new TaskError("That person can't open this kind of work. Give them the job in All accounts first, or choose someone else.");
  }
  const task = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(staffTasks)
      .values({ kind: input.kind, refId: input.kind === "manual" ? null : input.refId, title: input.title, note: input.note, assigneeId: input.assigneeId, createdBy: actor.id, dueOn: input.dueOn })
      .returning();
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: "task.created", entityType: "staff_task", entityId: String(row!.id), details: { assignee: input.assigneeId, kind: input.kind } });
    return row!;
  });
  if (notify && input.assigneeId !== actor.id) {
    const [to] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, input.assigneeId));
    if (to) await notify(to, { id: task.id, title: task.title, href: task.refId ? TASK_KIND[task.kind].href(task.refId) : null }).catch(() => undefined);
  }
  return task;
}

async function loadForChange(db: Pick<Database, "select">, actor: Who, id: number) {
  const [t] = await db.select().from(staffTasks).where(eq(staffTasks.id, id));
  if (!t) throw new TaskError("That task no longer exists.");
  const mine = t.assigneeId === actor.id || t.createdBy === actor.id;
  if (!mine && !actor.roles.includes("admin")) throw new TaskError("Only the person it's for, whoever set it, or an admin can change this task.");
  return t;
}

export async function setTaskStatus(db: Database, actor: Who, id: number, status: "open" | "done") {
  await loadForChange(db, actor, id);
  await db.transaction(async (tx) => {
    await tx
      .update(staffTasks)
      .set({ status, doneBy: status === "done" ? actor.id : null, doneAt: status === "done" ? new Date() : null, updatedAt: new Date() })
      .where(eq(staffTasks.id, id));
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: status === "done" ? "task.done" : "task.reopened", entityType: "staff_task", entityId: String(id) });
  });
}

export async function reassignTask(db: Database, actor: Who, id: number, assigneeId: string) {
  const t = await loadForChange(db, actor, id);
  const allowed = await assignableStaff(db, t.kind);
  if (!allowed.some((p) => p.id === assigneeId)) throw new TaskError("That person can't open this kind of work.");
  await db.transaction(async (tx) => {
    await tx.update(staffTasks).set({ assigneeId, updatedAt: new Date() }).where(eq(staffTasks.id, id));
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: "task.reassigned", entityType: "staff_task", entityId: String(id), details: { assignee: assigneeId } });
  });
}

const view = {
  id: staffTasks.id,
  kind: staffTasks.kind,
  refId: staffTasks.refId,
  title: staffTasks.title,
  note: staffTasks.note,
  status: staffTasks.status,
  dueOn: staffTasks.dueOn,
  createdAt: staffTasks.createdAt,
  doneAt: staffTasks.doneAt,
  assigneeId: staffTasks.assigneeId,
  createdBy: staffTasks.createdBy,
  assigneeName: sql<string | null>`(select name from users where id = ${staffTasks.assigneeId})`,
  creatorName: sql<string | null>`(select name from users where id = ${staffTasks.createdBy})`,
};

/** Open tasks first (soonest due first), then the last 30 days of done ones. */
export async function listTasks(db: Pick<Database, "select">, opts: { assigneeId?: string; includeDone?: boolean } = {}) {
  const who = opts.assigneeId ? eq(staffTasks.assigneeId, opts.assigneeId) : undefined;
  const recentDone = and(eq(staffTasks.status, "done"), sql`${staffTasks.doneAt} > now() - interval '30 days'`);
  const status = opts.includeDone ? or(eq(staffTasks.status, "open"), recentDone) : eq(staffTasks.status, "open");
  return db
    .select(view)
    .from(staffTasks)
    .where(and(who, status))
    .orderBy(desc(sql`${staffTasks.status} = 'open'`), sql`${staffTasks.dueOn} asc nulls last`, desc(staffTasks.createdAt))
    .limit(200);
}

/** Open tasks linked to one record, for the assign box on that record's page. */
export async function tasksFor(db: Pick<Database, "select">, kind: TaskKind, refId: string) {
  return db
    .select(view)
    .from(staffTasks)
    .where(and(eq(staffTasks.kind, kind), eq(staffTasks.refId, refId)))
    .orderBy(desc(sql`${staffTasks.status} = 'open'`), desc(staffTasks.createdAt))
    .limit(20);
}

export async function openTaskCount(db: Pick<Database, "select">, userId: string) {
  const [row] = await db.select({ n: count() }).from(staffTasks).where(and(eq(staffTasks.assigneeId, userId), eq(staffTasks.status, "open")));
  return row?.n ?? 0;
}

/** Unassigned open tasks (their assignee left), for admins. */
export async function orphanedTaskCount(db: Pick<Database, "select">) {
  const [row] = await db.select({ n: count() }).from(staffTasks).where(and(isNull(staffTasks.assigneeId), eq(staffTasks.status, "open")));
  return row?.n ?? 0;
}
