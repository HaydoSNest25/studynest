import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { ComposeForm } from "@/components/messages/compose-form";
import { toChat } from "@/components/messages/thread";
import { LiveThread } from "@/components/messages/live-thread";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { openConversation } from "@/modules/messaging/messaging";
import { replyToConversation, reportFromStudent } from "../actions";

export default function ConversationPage(props: PageProps<"/student/messages/[id]">) {
  return (
    <>
      <Link href="/student/messages" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <Icon name="chevron" className="size-4 rotate-180" />
        All messages
      </Link>
      <Suspense fallback={<div aria-busy className="mt-6 h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Conversation {...props} />
      </Suspense>
    </>
  );
}

async function Conversation({ params, searchParams }: PageProps<"/student/messages/[id]">) {
  const me = await requireUser({ roles: ["student"] });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const data = await openConversation(getDb(), me, id);
  if (!data) notFound();
  const q = await searchParams;
  const c = data.conversation;
  return (
    <>
      <h1 className="mt-4 mb-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">{c.subject}</h1>
      <p className="mb-6 text-sm text-zinc-500">
        {c.kind === "support" ? "With the StudyNest team" : "With the host. Phone numbers and emails are hidden until a stay is agreed."}
        {c.status === "closed" ? " · Closed" : ""}
      </p>
      {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      {q.reported && <Alert tone="info">Thanks. Our team will look at that message.</Alert>}
      <div className="mb-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3 shadow-sm sm:p-4">
        <LiveThread
          conversationId={c.id}
          initial={toChat(data.messages)}
          viewerId={me.id}
          readBefore={data.readBefore}
          theirRead={data.theirRead}
          otherLabel={c.kind === "support" ? "the team" : "the host"}
          report={reportFromStudent}
        />
      </div>
      {c.status === "closed" ? (
        <p className="rounded-2xl border border-zinc-200 bg-surface p-5 text-zinc-600 shadow-sm">
          This conversation is closed. <Link href="/student/messages" className="text-brand-700 underline">Start a new one</Link> if you need more help.
        </p>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <ComposeForm action={replyToConversation} hidden={{ conversationId: String(c.id) }} submitLabel="Send Reply" typingFor={c.id} />
        </div>
      )}
    </>
  );
}
