import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { ComposeForm } from "@/components/messages/compose-form";
import { Thread } from "@/components/messages/thread";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { openConversation } from "@/modules/messaging/messaging";
import { verifiedStudents } from "@/modules/students/verification";
import { replyToConversation, reportFromHost } from "../actions";

export default function ConversationPage(props: PageProps<"/host/messages/[id]">) {
  return (
    <>
      <Link href="/host/messages" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        All messages
      </Link>
      <Suspense fallback={<div aria-busy className="mt-6 h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Conversation {...props} />
      </Suspense>
    </>
  );
}

async function Conversation({ params, searchParams }: PageProps<"/host/messages/[id]">) {
  const me = await requireUser({ roles: ["host"] });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const data = await openConversation(getDb(), me, id);
  if (!data) notFound();
  const q = await searchParams;
  const c = data.conversation;
  const studentVerified = c.kind === "enquiry" && c.studentId ? (await verifiedStudents(getDb(), [c.studentId])).has(c.studentId) : false;
  return (
    <>
      <h1 className="mt-4 mb-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">{c.subject}</h1>
      <p className="mb-6 text-sm text-zinc-500">
        {c.kind === "support" ? "With the StudyNest team" : "Student enquiry"}
        {c.kind === "enquiry" && (studentVerified ? " · Student verified" : " · Student not verified yet")}
        {c.status === "closed" ? " · Closed" : ""}
      </p>
      {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      {q.reported && <Alert tone="info">Thanks. Our team will look at that message.</Alert>}
      <div className="mb-6 rounded-2xl border border-zinc-200 bg-surface p-4 shadow-sm sm:p-6">
        <Thread
          messages={data.messages}
          viewerId={me.id}
          actions={(m) => (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer text-zinc-500 hover:text-zinc-800">Report</summary>
              <form action={reportFromHost} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="messageId" value={m.id} />
                <input type="hidden" name="conversationId" value={c.id} />
                <label className="block">
                  <span className="sr-only">What&apos;s wrong with this message?</span>
                  <input name="reason" required minLength={5} maxLength={1000} placeholder="What's wrong?" className="rounded-md border border-zinc-300 px-3 py-1.5" />
                </label>
                <button type="submit" className="rounded-md px-3 py-1.5 font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">
                  Report message
                </button>
              </form>
            </details>
          )}
        />
      </div>
      {c.status === "closed" ? (
        <p className="rounded-2xl border border-zinc-200 bg-surface p-5 text-zinc-600 shadow-sm">
          This conversation is closed. <Link href="/host/messages" className="text-brand-700 underline">Start a new one</Link> if you need more help.
        </p>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <ComposeForm action={replyToConversation} hidden={{ conversationId: String(c.id) }} submitLabel="Send reply" />
        </div>
      )}
    </>
  );
}
