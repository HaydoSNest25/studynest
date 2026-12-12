"use client";
// Live chat with the StudyNest team inside the "Message us" panel, for signed-in
// students and hosts (D-069). Carries on in their open support conversation, so the
// same chat shows in Messages and staff answer it from the admin inbox.
import { useActionState, useEffect, useRef, useState } from "react";
import { LiveThread, type ChatMessage } from "@/components/messages/live-thread";
import { Icon } from "@/components/app/icons";
import { sendChatMessage, type ChatSendState } from "./actions";

type ChatData = { id: number; messages: ChatMessage[]; readBefore: number; theirRead: number } | null;

export function LiveChatPanel({ viewerId, chat: initial, online, inboxHref }: { viewerId: string; chat: ChatData; online: boolean; inboxHref: string }) {
  const [chat, setChat] = useState<ChatData>(initial);
  const box = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: ChatSendState, data: FormData) => {
    const result = await sendChatMessage(prev, data);
    // The first message starts a conversation, so load it to show the thread.
    if (result?.ok && result.conversationId !== chat?.id) {
      const res = await fetch("/api/support/chat", { cache: "no-store" });
      if (res.ok) setChat(((await res.json()) as { chat: ChatData }).chat);
    }
    return result;
  }, null);

  useEffect(() => {
    if (!state?.ok) return;
    form.current?.reset();
    box.current?.focus();
  }, [state]);

  return (
    <div className="flex max-h-[min(70vh,34rem)] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-50/60 p-3">
        {chat ? (
          <LiveThread key={chat.id} conversationId={chat.id} initial={chat.messages} viewerId={viewerId} readBefore={chat.readBefore} theirRead={chat.theirRead} otherLabel="the team" />
        ) : (
          <p className="px-2 py-6 text-center text-sm text-zinc-600">
            {online ? "Someone from the team is around. Say hello and we'll answer here." : "Leave a message. We'll answer here and email you when we do."}
          </p>
        )}
      </div>
      <form ref={form} action={action} className="border-t border-zinc-100 p-3">
        {state && !state.ok && <p role="alert" className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        <label htmlFor="live-chat-body" className="sr-only">Your message</label>
        <div className="flex items-end gap-2">
          <textarea
            id="live-chat-body"
            ref={box}
            name="body"
            autoFocus
            rows={2}
            required
            maxLength={4000}
            placeholder="Type a message"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
                e.preventDefault();
                form.current?.requestSubmit();
              }
            }}
            className="block min-h-11 w-full resize-none rounded-xl border border-zinc-300 bg-surface px-3 py-2 text-[15px] outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
          />
          <button type="submit" disabled={pending} aria-label="Send" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-60">
            <Icon name="chevron" className="size-5" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-600">
          <a href={inboxHref} className="font-medium text-brand-700 hover:underline">All Messages</a>
          <span>Urgent or unsafe? Call <strong className="text-zinc-900">000</strong></span>
        </div>
      </form>
    </div>
  );
}
