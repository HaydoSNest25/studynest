import type { ReactNode } from "react";

export type ThreadMessage = {
  id: number;
  body: string;
  masked: boolean;
  fromStaff: boolean;
  senderId: string | null;
  senderName: string | null;
  hiddenAt: Date | null;
  createdAt: Date;
};

const when = (d: Date) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" }).format(d);

// Messages as chat bubbles: the viewer's own on the right. `actions` adds controls
// under other people's messages (report, or hide for staff).
export function Thread({
  messages,
  viewerId,
  teamIsMe = false,
  actions,
}: {
  messages: ThreadMessage[];
  viewerId: string;
  teamIsMe?: boolean;
  actions?: (m: ThreadMessage) => ReactNode;
}) {
  return (
    <ol className="space-y-4" aria-label="Messages">
      {messages.map((m) => {
        const mine = teamIsMe ? m.fromStaff : m.senderId === viewerId;
        const who = m.fromStaff ? `StudyNest team${teamIsMe && m.senderName ? ` (${m.senderName})` : ""}` : (m.senderName ?? "Former member");
        return (
          <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 ${mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm border border-zinc-200 bg-surface"} ${m.hiddenAt ? "opacity-60" : ""}`}
            >
              <p className={`mb-1 text-xs font-medium ${mine ? "text-on-brand" : "text-zinc-500"}`}>
                {mine ? "You" : <span translate="no">{who}</span>} · <time dateTime={m.createdAt.toISOString()}>{when(m.createdAt)}</time>
              </p>
              <p translate="no" className="whitespace-pre-wrap break-words">{m.body}</p>
              {m.hiddenAt && <p className="mt-2 text-xs font-medium">Hidden by our team. Only staff can see this.</p>}
              {m.masked && (
                <p className={`mt-2 text-xs ${mine ? "text-on-brand" : "text-zinc-500"}`}>
                  Contact details are hidden until a booking is confirmed, to keep everyone safe.
                </p>
              )}
            </div>
            {!mine && actions?.(m)}
          </li>
        );
      })}
    </ol>
  );
}

/** Messages as plain data for the live chat (dates as text). */
export function toChat(messages: ThreadMessage[]) {
  return messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), hiddenAt: m.hiddenAt?.toISOString() ?? null }));
}
