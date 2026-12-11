// Task list and "Assign to someone" box, shared by the Tasks page and record pages (D-057).
import Link from "next/link";
import { getDb } from "@/db";
import { assignableStaff, TASK_KIND, tasksFor, type listTasks, type TaskKind } from "@/modules/staff-tasks/tasks";
import { Badge, SmallButton, sydney } from "../ui";
import { createTaskAction, reassignTaskAction, taskStatusAction } from "./actions";

type Task = Awaited<ReturnType<typeof listTasks>>[number];
const field = "block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20";

function todaySydney() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
}

export function TaskRow({ t, me, admin, people, back }: { t: Task; me: string; admin: boolean; people: { id: string; name: string }[]; back: string }) {
  const href = t.refId ? TASK_KIND[t.kind].href(t.refId) : null;
  const overdue = t.status === "open" && t.dueOn != null && t.dueOn < todaySydney();
  const canChange = admin || t.assigneeId === me || t.createdBy === me;
  return (
    <li className="rounded-xl border border-zinc-200 bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-semibold ${t.status === "done" ? "text-zinc-500 line-through" : "text-zinc-900"}`}>{t.title}</span>
        {t.kind !== "manual" && <Badge>{TASK_KIND[t.kind].label}</Badge>}
        {t.status === "done" ? <Badge tone="brand">Done</Badge> : overdue ? <Badge tone="red">Overdue</Badge> : null}
        {t.dueOn && t.status === "open" && <span className="text-sm text-zinc-600">Due {sydney(new Date(`${t.dueOn}T12:00:00Z`), false)}</span>}
      </div>
      {t.note && <p className="mt-2 text-sm whitespace-pre-wrap text-zinc-700">{t.note}</p>}
      <p className="mt-2 text-xs text-zinc-600">
        For {t.assigneeName ?? "nobody (they left the team)"} · set by {t.creatorName ?? "a former team member"} on {sydney(t.createdAt, false)}
        {t.doneAt && ` · done ${sydney(t.doneAt, false)}`}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {href && (
          <Link href={href} className="rounded-md px-3 py-1.5 text-sm font-medium text-brand-700 ring-1 ring-brand-200 ring-inset hover:bg-brand-50">
            Open {TASK_KIND[t.kind].label.toLowerCase()}
          </Link>
        )}
        {canChange && (
          <form action={taskStatusAction}>
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="status" value={t.status === "open" ? "done" : "open"} />
            <SmallButton>{t.status === "open" ? "Mark done" : "Reopen"}</SmallButton>
          </form>
        )}
        {canChange && t.status === "open" && people.length > 1 && (
          <form action={reassignTaskAction} className="flex items-center gap-2">
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="back" value={back} />
            <label className="sr-only" htmlFor={`reassign-${t.id}`}>Hand &ldquo;{t.title}&rdquo; to</label>
            <select id={`reassign-${t.id}`} name="assigneeId" defaultValue={t.assigneeId ?? ""} className="rounded-md border border-zinc-300 bg-surface px-2 py-1.5 text-sm">
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <SmallButton>Hand over</SmallButton>
          </form>
        )}
      </div>
    </li>
  );
}

export function NewTaskForm({ kind, refId, people, back, me, defaultTitle }: { kind: TaskKind; refId?: string; people: { id: string; name: string }[]; back: string; me: string; defaultTitle?: string }) {
  const id = `task-${kind}`;
  if (people.length === 0) return <p className="text-sm text-zinc-600">Nobody on the team can open this kind of work yet. Give someone the job in All accounts.</p>;
  return (
    <form action={createTaskAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="back" value={back} />
      {refId && <input type="hidden" name="refId" value={refId} />}
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-title`} className="mb-1 block text-sm font-medium">What needs doing</label>
        <input id={`${id}-title`} name="title" required minLength={3} maxLength={140} defaultValue={defaultTitle} className={field} />
      </div>
      <div>
        <label htmlFor={`${id}-who`} className="mb-1 block text-sm font-medium">Who it&apos;s for</label>
        <select id={`${id}-who`} name="assigneeId" defaultValue={people.some((p) => p.id === me) ? me : people[0]!.id} className={field}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `${p.name} (you)` : p.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-due`} className="mb-1 block text-sm font-medium">Due (optional)</label>
        <input id={`${id}-due`} name="dueOn" type="date" className={field} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-note`} className="mb-1 block text-sm font-medium">Note (optional)</label>
        <textarea id={`${id}-note`} name="note" rows={2} maxLength={2000} className={field} />
      </div>
      <div className="sm:col-span-2">
        <SmallButton>Assign task</SmallButton>
      </div>
    </form>
  );
}

/** For a record page: its tasks and a form to assign a new one. */
export async function AssignBox({ kind, refId, me, title }: { kind: TaskKind; refId: string; me: { id: string; roles: readonly string[] }; title: string }) {
  const db = getDb();
  const [tasks, people] = await Promise.all([tasksFor(db, kind, refId), assignableStaff(db, kind)]);
  const back = TASK_KIND[kind].href(refId)!;
  const admin = me.roles.includes("admin");
  return (
    <section id="tasks" aria-labelledby="tasks-heading" className="mt-6 max-w-3xl rounded-xl border border-zinc-200 bg-surface p-6">
      <h2 id="tasks-heading" className="mb-3 text-lg font-semibold">Tasks</h2>
      {tasks.length > 0 && (
        <ul className="mb-5 space-y-3">
          {tasks.map((t) => <TaskRow key={t.id} t={t} me={me.id} admin={admin} people={people} back={back} />)}
        </ul>
      )}
      <details open={tasks.length === 0} className="group">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">Assign to someone</summary>
        <div className="mt-3">
          <NewTaskForm kind={kind} refId={refId} people={people} back={back} me={me.id} defaultTitle={title} />
        </div>
      </details>
    </section>
  );
}
