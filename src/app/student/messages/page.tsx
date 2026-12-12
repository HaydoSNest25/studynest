import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { ComposeForm } from "@/components/messages/compose-form";
import { InboxList } from "@/components/messages/inbox-list";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listMemberConversations } from "@/modules/messaging/messaging";
import { startConversation } from "./actions";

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
        <InboxList rows={rows} base="/student/messages" enquiryLabel="Question to a host" />
      )}
      <Panel title="Message the StudyNest team" icon="message" id="new-message">
        <ComposeForm action={startConversation} withSubject submitLabel="Send Message" note="We usually reply within one business day." />
      </Panel>
    </>
  );
}
