"use client";
// Live chat with the StudyNest team inside the "Message us" panel, for signed-in
// students and hosts (D-069). Carries on in their open support conversation, so the
// same chat shows in Messages and staff answer it from the admin inbox.
// D-073: who you're talking with, typing dots both ways, a notice when they've left,
// End Chat with an emailed transcript, and a thumbs up or down rating.
import { useActionState, useEffect, useRef, useState } from "react";
import { LiveThread, useTypingPing, type ChatMessage, type ChatPresence } from "@/components/messages/live-thread";
import { Icon } from "@/components/app/icons";
import { endChatAction, rateChatAction, sendChatMessage, type ChatSendState } from "./actions";

type ChatData = { id: number; messages: ChatMessage[]; readBefore: number; theirRead: number } | null;

export function LiveChatPanel({ viewerId, chat: initial, online, inboxHref }: { viewerId: string; chat: ChatData; online: boolean; inboxHref: string }) {
  const [chat, setChat] = useState<ChatData>(initial);
  const [presence, setPresence] = useState<ChatPresence>({ typing: false, agent: null, agentLeft: false });
  const [ended, setEnded] = useState<{ id: number; emailed: boolean } | null>(null);
  const [rated, setRated] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const ping = useTypingPing(chat?.id);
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

  async function end() {
    if (!chat) return;
    setBusy(true);
    const out = await endChatAction(chat.id).catch(() => null);
    setBusy(false);
    if (out?.ok) {
      setEnded({ id: chat.id, emailed: out.emailed });
      setChat(null);
    }
  }

  async function rate(rating: "good" | "bad") {
    if (!ended) return;
    setRated(true);
    await rateChatAction(ended.id, rating).catch(() => {});
  }

  if (ended) {
    return (
      <div className="space-y-4 p-5 text-center" role="status">
        <p className="font-semibold text-zinc-900">Chat Ended</p>
        <p className="text-sm text-zinc-600">{ended.emailed ? "We've emailed you a copy of the chat." : "You'll find the chat in your Messages."}</p>
        {rated ? (
          <p className="text-sm font-medium text-brand-700">Thanks for the feedback.</p>
        ) : (
          <div>
            <p className="mb-2 text-sm text-zinc-700">How did we do?</p>
            <div className="flex justify-center gap-3">
              <button type="button" onClick={() => rate("good")} className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:border-brand-300 hover:bg-brand-50">
                <span aria-hidden>👍</span> Helpful
              </button>
              <button type="button" onClick={() => rate("bad")} className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:border-brand-300 hover:bg-brand-50">
                <span aria-hidden>👎</span> Not Helpful
              </button>
            </div>
          </div>
        )}
        <button type="button" onClick={() => { setEnded(null); setRated(false); }} className="text-sm font-medium text-brand-700 hover:underline">
          Start a New Chat
        </button>
      </div>
    );
  }

  const status = !chat
    ? null
    : presence.agent && !presence.agentLeft
      ? `You're talking with ${presence.agent} from StudyNest`
      : presence.agent
        ? `${presence.agent} has stepped away`
        : online
          ? "Waiting for someone from the team to join"
          : "The team will reply here and by email";

  return (
    <div className="flex max-h-[min(70vh,34rem)] flex-col">
      {status && (
        <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2 text-xs">
          <span className="flex items-center gap-2 font-medium text-zinc-700">
            {presence.agentPhoto ? (
              <span className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={presence.agentPhoto} alt="" className="size-7 rounded-full object-cover" />
                <span aria-hidden className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-white ${presence.agent && !presence.agentLeft ? "bg-emerald-500" : "bg-zinc-400"}`} />
              </span>
            ) : (
              <span aria-hidden className={`size-2 rounded-full ${presence.agent && !presence.agentLeft ? "bg-emerald-500" : "bg-zinc-400"}`} />
            )}
            {status}
          </span>
          <button type="button" onClick={end} disabled={busy} className="shrink-0 font-semibold text-zinc-600 hover:text-red-700 hover:underline disabled:opacity-60">
            End Chat
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1 bg-zinc-50/60 px-3">
        {chat ? (
          <LiveThread
            key={chat.id}
            conversationId={chat.id}
            initial={chat.messages}
            viewerId={viewerId}
            readBefore={chat.readBefore}
            theirRead={chat.theirRead}
            otherLabel="the team"
            className="max-h-[min(48vh,22rem)]"
            onPresence={setPresence}
            leftNote={(agent) => `${agent} has left the chat. We'll reply here and email you.`}
          />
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
            onInput={ping}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches) {
                e.preventDefault();
                if (e.currentTarget.value.trim()) form.current?.requestSubmit();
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
