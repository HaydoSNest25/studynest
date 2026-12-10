import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { ComposeForm } from "@/components/messages/compose-form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listMemberConversations } from "@/modules/messaging/messaging";
import { startConversation } from "./actions";

const when = (d: Date) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" }).format(d);

export default function MessagesPage() {
  return (
    <>
      <PageHeader
        title="Messages"
        intro="Questions to hosts about their rooms, and messages with the StudyNest team."
      />
      <Suspense fallback={<div aria-busy className="h-40 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Inbox />
      </Suspense>
    </>
  );
}

async function Inbox() {
  const me = await requireUser({ roles: ["student"] });
  const rows = await listMemberConversations(getDb(), me.id);
  return (
    <>
      {rows.length === 0 ? (
        <div className="mb-6 rounded-2xl border border-dashed border-zinc-300 bg-surface p-8 text-center">
          <Icon name="message" className="mx-auto size-8 text-zinc-400" />
          <p className="mt-2 font-medium text-zinc-900">No messages yet</p>
          <p className="text-sm text-zinc-600">Ask a host about a room from its page, or send our team a message below.</p>
        </div>
      ) : (
        <ul className="mb-6 divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-sm">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/student/messages/${c.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-zinc-50">
                <span className="min-w-0">
                  <span className={`block truncate ${c.unread ? "font-semibold" : ""}`}>{c.subject}</span>
                  <span className="text-sm text-zinc-500">
                    {c.kind === "support" ? "StudyNest team" : "Question to a host"} · {when(c.lastMessageAt)}
                    {c.status === "closed" ? " · Closed" : ""}
                  </span>
                </span>
                {c.unread > 0 && (
                  <span className="shrink-0 rounded-full bg-brand-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {c.unread} new<span className="sr-only"> messages</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Panel title="Message the StudyNest team" icon="message" id="new-message">
        <ComposeForm action={startConversation} withSubject submitLabel="Send message" note="We usually reply within one business day." />
      </Panel>
    </>
  );
}
