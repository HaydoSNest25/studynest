import Link from "next/link";
import { AssignBox } from "../../tasks/task-ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComposeForm } from "@/components/messages/compose-form";
import { toChat } from "@/components/messages/thread";
import { LiveThread } from "@/components/messages/live-thread";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { openConversation } from "@/modules/messaging/messaging";
import { AdminPage, Badge, Notice, SmallButton } from "../../ui";
import { changeConversationStatus, replyAsTeam } from "../actions";
import { BrandLoader } from "@/components/brand-loader";

// Quick replies for live chat (D-073). They drop into the box to edit before sending.
const TEAM_REPLIES = [
  "Hi, thanks for getting in touch. I'm looking into this now.",
  "Could you tell me the booking or room this is about?",
  "Thanks for waiting. Here's what I found:",
  "Is there anything else I can help with today?",
];

export default function TeamConversationPage(props: PageProps<"/admin/messages/[id]">) {
  return (
    <AdminPage title="Conversation" actions={<Link href="/admin/messages" className="text-sm text-brand-700 underline">All messages</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Conversation {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Conversation({ params, searchParams }: PageProps<"/admin/messages/[id]">) {
  const me = await requireStaff("messages");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const data = await openConversation(getDb(), me, id);
  if (!data || data.conversation.kind !== "support") notFound();
  const c = data.conversation;
  const member = data.people.find((p) => p.id === (c.hostId ?? c.studentId));
  return (
    <>
      <Notice searchParams={await searchParams} />
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">{c.subject}</h2>
          <p className="text-sm text-zinc-600">
            {member ? (
              c.hostId ? (
                <Link href={`/admin/hosts/${c.hostId}`} className="text-brand-700 underline">{member.name}</Link>
              ) : (
                member.name
              )
            ) : (
              "Deleted account"
            )}{" "}
            {c.hostId ? "(host)" : "(student)"} <Badge tone={c.status === "open" ? "brand" : "grey"}>{c.status === "open" ? "Open" : "Closed"}</Badge>{c.rating && <> <Badge tone={c.rating === "good" ? "brand" : "grey"}>{c.rating === "good" ? "Rated Helpful" : "Rated Not Helpful"}</Badge></>}
          </p>
        </div>
        <form action={changeConversationStatus}>
          <input type="hidden" name="conversationId" value={c.id} />
          <input type="hidden" name="status" value={c.status === "open" ? "closed" : "open"} />
          <SmallButton>{c.status === "open" ? "Close Conversation" : "Reopen Conversation"}</SmallButton>
        </form>
      </div>
      <div className="mb-6">
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3 sm:p-4">
          <LiveThread conversationId={c.id} initial={toChat(data.messages)} viewerId={me.id} teamIsMe readBefore={data.readBefore} theirRead={data.theirRead} otherLabel={member?.name ?? "them"} />
        </div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-surface p-5">
        <ComposeForm
          action={replyAsTeam}
          hidden={{ conversationId: String(c.id) }}
          submitLabel="Send Reply as StudyNest Team"
          typingFor={c.id}
          suggestions={c.kind === "support" ? TEAM_REPLIES : undefined}
          note={c.status === "closed" ? "Replying reopens the conversation. They'll get an email saying there's a new message." : "They'll get an email saying there's a new message (not the message itself)."}
        />
      </div>
      <AssignBox kind="message" refId={String(c.id)} me={me} title={`Reply: ${c.subject}`} />
    </>
  );
}
