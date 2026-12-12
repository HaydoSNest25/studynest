"use client";
// The chat view (Hayden: "world-class chat"). Messages grouped by day and sender,
// a "New" divider at the first unread message, "Seen" under your latest message once
// the other side has read it, and live updates: it checks for new messages every few
// seconds while the tab is open, slowing down when nothing is happening. Live chat
// extras (D-073): typing dots for the other side, a notice when the team member
// answering has left, and "(1) New message" in the tab title while it's in the background.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type ChatPresence = { typing: boolean; agent: string | null; agentId?: string | null; agentPhoto?: string | null; agentLeft: boolean };

/** Tells the other side "typing…" at most every few seconds while someone types. */
export function useTypingPing(conversationId: number | null | undefined) {
  const last = useRef(0);
  return useCallback(() => {
    if (!conversationId) return;
    const now = Date.now();
    if (now - last.current < 3_000) return;
    last.current = now;
    void fetch(`/api/messages/${conversationId}/typing`, { method: "POST", cache: "no-store" }).catch(() => {});
  }, [conversationId]);
}

export type ChatMessage = {
  id: number;
  body: string;
  masked: boolean;
  fromStaff: boolean;
  senderId: string | null;
  senderName: string | null;
  hiddenAt: string | null;
  createdAt: string;
};

const TZ = "Australia/Sydney";
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("en-AU", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
function dayLabel(key: string) {
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return new Intl.DateTimeFormat("en-AU", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(`${key}T12:00:00`));
}

const FAST = 4_000;
const SLOW = 20_000;
const IDLE_AFTER = 120_000;

export function LiveThread({
  conversationId,
  initial,
  viewerId,
  teamIsMe = false,
  readBefore,
  theirRead: initialRead,
  otherLabel,
  report,
  className = "max-h-[65vh]",
  onPresence,
  leftNote,
}: {
  conversationId: number;
  initial: ChatMessage[];
  viewerId: string;
  teamIsMe?: boolean;
  readBefore: number;
  theirRead: number;
  otherLabel: string;
  report?: (form: FormData) => Promise<void>;
  /** Height rules for the scrolling area, so it fits whatever holds it. */
  className?: string;
  onPresence?: (p: ChatPresence) => void;
  /** Shown when the team member answering has left (member side of live chat). */
  leftNote?: (agent: string) => string;
}) {
  const [presence, setPresence] = useState<ChatPresence>({ typing: false, agent: null, agentLeft: false });
  const unseen = useRef(0);
  const baseTitle = useRef<string | null>(null);
  const [extra, setExtra] = useState<ChatMessage[]>([]);
  const [theirRead, setTheirRead] = useState(initialRead);
  const all = useMemo(() => {
    const byId = new Map<number, ChatMessage>();
    for (const m of [...initial, ...extra]) byId.set(m.id, m);
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }, [initial, extra]);
  const lastId = all.at(-1)?.id ?? 0;
  const lastIdRef = useRef(0);
  useEffect(() => {
    lastIdRef.current = lastId;
  }, [lastId]);
  const lastActivity = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const firstUnread = all.find((m) => m.id > readBefore && !isMine(m));

  function isMine(m: ChatMessage) {
    return teamIsMe ? m.fromStaff : m.senderId === viewerId;
  }

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/messages/${conversationId}?after=${lastIdRef.current}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { messages: ChatMessage[]; theirRead: number } & Partial<ChatPresence>;
      setTheirRead(data.theirRead);
      const p = { typing: !!data.typing, agent: data.agent ?? null, agentId: data.agentId ?? null, agentPhoto: data.agentPhoto ?? null, agentLeft: !!data.agentLeft };
      setPresence(p);
      onPresence?.(p);
      if (p.typing) lastActivity.current = Date.now();
      if (data.messages.length) {
        lastActivity.current = Date.now();
        setExtra((prev) => [...prev, ...data.messages]);
        // A quiet nudge in the tab title while the page is in the background.
        const theirs = data.messages.filter((m) => (teamIsMe ? !m.fromStaff : m.senderId !== viewerId)).length;
        if (theirs && document.hidden) {
          if (baseTitle.current === null) baseTitle.current = document.title;
          unseen.current += theirs;
          document.title = `(${unseen.current}) New message · ${baseTitle.current}`;
        }
      }
    } catch {
      // Offline for a moment: try again next time.
    }
  }, [conversationId, onPresence, teamIsMe, viewerId]);

  // Put the tab title back once the page is looked at again.
  useEffect(() => {
    const reset = () => {
      if (!document.hidden && baseTitle.current !== null) {
        document.title = baseTitle.current;
        baseTitle.current = null;
        unseen.current = 0;
      }
    };
    document.addEventListener("visibilitychange", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      reset();
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    lastActivity.current = Date.now();
    const schedule = () => {
      if (stopped || document.hidden) return;
      const wait = Date.now() - lastActivity.current > IDLE_AFTER ? SLOW : FAST;
      timer = setTimeout(async () => {
        await poll();
        schedule();
      }, wait);
    };
    const wake = () => {
      clearTimeout(timer);
      if (!document.hidden) {
        lastActivity.current = Date.now();
        void poll().then(schedule);
      }
    };
    schedule();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, [poll]);

  // Open at the first unread message (or the bottom); follow new messages if already near the bottom.
  const opened = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!opened.current) {
      opened.current = true;
      const target = firstUnread ? el.querySelector<HTMLElement>(`[data-id="${firstUnread.id}"]`) : null;
      if (target) el.scrollTop = Math.max(0, target.offsetTop - el.offsetTop - 48);
      else el.scrollTop = el.scrollHeight;
      return;
    }
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [lastId, firstUnread, presence.typing]);

  const myLast = [...all].reverse().find(isMine);

  if (all.length === 0) return <p className="py-8 text-center text-zinc-600">No messages yet.</p>;

  return (
    <div ref={box} role="log" aria-label="Messages" aria-live="polite" tabIndex={0} className={`${className} min-h-48 overflow-y-auto overscroll-contain px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-600 sm:px-2`}>
      <ol className="space-y-1">
        {all.map((m, i) => {
          const prev = all[i - 1];
          const mine = isMine(m);
          const day = dayKey(m.createdAt);
          const newDay = !prev || day !== dayKey(prev.createdAt);
          const sameRun = !newDay && !!prev && prev.senderId === m.senderId && prev.fromStaff === m.fromStaff && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
          const who = m.fromStaff ? `StudyNest team${teamIsMe && m.senderName ? ` (${m.senderName})` : ""}` : (m.senderName ?? "Former member");
          return (
            <li key={m.id} data-id={m.id} className={sameRun ? "" : "pt-3"}>
              {newDay && (
                <p className="my-3 flex items-center gap-3 text-xs font-semibold text-zinc-600 before:h-px before:flex-1 before:bg-zinc-200 after:h-px after:flex-1 after:bg-zinc-200">
                  {dayLabel(day)}
                </p>
              )}
              {firstUnread?.id === m.id && (
                <p className="my-3 flex items-center gap-3 text-xs font-semibold text-brand-700 before:h-px before:flex-1 before:bg-brand-300 after:h-px after:flex-1 after:bg-brand-300">
                  New
                </p>
              )}
              <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                {!sameRun && (
                  <p className="mb-1 flex items-center gap-1.5 px-1 text-xs font-medium text-zinc-600">
                    {!mine && m.fromStaff && presence.agentPhoto && m.senderId === presence.agentId && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={presence.agentPhoto} alt="" className="size-6 rounded-full object-cover" />
                    )}
                    <span>{mine ? "You" : <span translate="no">{who}</span>} · <time dateTime={m.createdAt}>{time(m.createdAt)}</time></span>
                  </p>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[75%] ${mine ? "rounded-br-md bg-brand-600 text-white" : "rounded-bl-md border border-zinc-200 bg-surface"} ${m.hiddenAt ? "opacity-60" : ""}`}
                >
                  <p translate="no" className="break-words whitespace-pre-wrap">{m.body}</p>
                  {sameRun && <span className="sr-only">{`${mine ? "You" : who}, ${time(m.createdAt)}`}</span>}
                  {m.hiddenAt && <p className="mt-2 text-xs font-medium">Hidden by our team. Only staff can see this.</p>}
                  {m.masked && (
                    <p className={`mt-2 text-xs ${mine ? "text-on-brand" : "text-zinc-600"}`}>
                      Contact details are hidden until a booking is confirmed, to keep everyone safe.
                    </p>
                  )}
                </div>
                {mine && myLast?.id === m.id && (
                  <p className="mt-1 px-1 text-xs text-zinc-600">{theirRead >= m.id ? `Seen by ${otherLabel}` : "Sent"}</p>
                )}
                {!mine && report && !m.hiddenAt && (
                  <details className="mt-0.5 px-1 text-xs">
                    <summary className="cursor-pointer text-zinc-600 hover:text-zinc-900">Report</summary>
                    <form action={report} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="messageId" value={m.id} />
                      <input type="hidden" name="conversationId" value={conversationId} />
                      <label className="block">
                        <span className="sr-only">What&apos;s wrong with this message?</span>
                        <input name="reason" required minLength={5} maxLength={1000} placeholder="What's wrong?" className="rounded-md border border-zinc-300 bg-surface px-3 py-1.5 text-sm" />
                      </label>
                      <button type="submit" className="rounded-md px-3 py-1.5 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">
                        Report Message
                      </button>
                    </form>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {presence.typing && (
        <div className="mt-3 flex items-start" aria-label={`${presence.agent ?? otherLabel} is typing`} role="status">
          <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-zinc-200 bg-surface px-4 py-3">
            {[0, 150, 300].map((d) => (
              <span key={d} aria-hidden className="size-1.5 rounded-full bg-zinc-500 motion-safe:animate-bounce" style={{ animationDelay: `${d}ms` }} />
            ))}
          </span>
        </div>
      )}
      {leftNote && presence.agent && presence.agentLeft && !presence.typing && (
        <p className="mt-4 flex items-center gap-3 text-center text-xs font-medium text-zinc-600 before:h-px before:flex-1 before:bg-zinc-200 after:h-px after:flex-1 after:bg-zinc-200">
          {leftNote(presence.agent)}
        </p>
      )}
    </div>
  );
}
