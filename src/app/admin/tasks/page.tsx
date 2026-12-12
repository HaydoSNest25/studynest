import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { assignableStaff, listTasks } from "@/modules/staff-tasks/tasks";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Notice, Tab } from "../ui";
import { NewTaskForm, TaskRow } from "./task-ui";

export default function TasksPage(props: PageProps<"/admin/tasks">) {
  return (
    <AdminPage title="Tasks">
      <Suspense fallback={<BrandLoader />}>
        <Tasks {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Tasks({ searchParams }: PageProps<"/admin/tasks">) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const params = await searchParams;
  const admin = me.roles.includes("admin");
  const view = admin && params.view === "team" ? "team" : "mine";
  const db = getDb();
  const [tasks, people] = await Promise.all([
    listTasks(db, { assigneeId: view === "mine" ? me.id : undefined, includeDone: true }),
    assignableStaff(db, "manual"),
  ]);
  const open = tasks.filter((t) => t.status === "open");
  const done = tasks.filter((t) => t.status === "done");
  return (
    <>
      <Notice searchParams={params} />
      {admin && (
        <nav aria-label="Whose tasks" className="mb-5 flex gap-2">
          <Tab href="/admin/tasks" active={view === "mine"}>My tasks</Tab>
          <Tab href="/admin/tasks?view=team" active={view === "team"}>Whole team</Tab>
        </nav>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section aria-labelledby="open-heading">
          <h2 id="open-heading" className="mb-3 text-lg font-semibold">Open ({open.length})</h2>
          {open.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600">Nothing open. Nice work.</p>
          ) : (
            <ul className="space-y-3">
              {open.map((t) => <TaskRow key={t.id} t={t} me={me.id} admin={admin} people={people} back="/admin/tasks" />)}
            </ul>
          )}
          {done.length > 0 && (
            <>
              <h2 className="mt-8 mb-3 text-lg font-semibold">Done in the Last 30 Days ({done.length})</h2>
              <ul className="space-y-3">
                {done.map((t) => <TaskRow key={t.id} t={t} me={me.id} admin={admin} people={people} back="/admin/tasks" />)}
              </ul>
            </>
          )}
        </section>
        <section id="tasks" aria-labelledby="new-heading" className="h-fit rounded-xl border border-zinc-200 bg-surface p-5">
          <h2 id="new-heading" className="mb-1 text-lg font-semibold">New Task</h2>
          <p className="mb-4 text-sm text-zinc-600">For anything not tied to one record. To assign an enquiry, host, room, student, conversation or job application, use the Tasks box on its page.</p>
          <NewTaskForm kind="manual" people={people} back="/admin/tasks" me={me.id} />
        </section>
      </div>
    </>
  );
}
