// The inbox: who it's with, the latest message, when, and unread counts.
import Link from "next/link";
import { Icon } from "@/components/app/icons";

type Row = { id: number; kind: "support" | "enquiry"; subject: string; status: "open" | "closed"; lastMessageAt: Date; unread: number; preview: string | null; lastFromMe: boolean };

const TZ = "Australia/Sydney";
function shortWhen(d: Date) {
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(x);
  const now = new Date();
  if (day(d) === day(now)) return new Intl.DateTimeFormat("en-AU", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d);
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return new Intl.DateTimeFormat("en-AU", { timeZone: TZ, day: "numeric", month: "short" }).format(d);
}

export function InboxList({ rows, base, enquiryLabel }: { rows: Row[]; base: string; enquiryLabel: string }) {
  return (
    <ul className="mb-6 divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-sm">
      {rows.map((c) => (
        <li key={c.id}>
          <Link href={`${base}/${c.id}`} className={`flex items-start gap-3 p-4 transition hover:bg-zinc-50 ${c.unread ? "bg-brand-50/40" : ""}`}>
            <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-full ${c.kind === "support" ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700"}`}>
              <Icon name={c.kind === "support" ? "shield" : "message"} className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className={`truncate ${c.unread ? "font-semibold text-zinc-900" : "font-medium text-zinc-800"}`} translate="no">{c.subject}</span>
                <time dateTime={c.lastMessageAt.toISOString()} className={`shrink-0 text-xs ${c.unread ? "font-semibold text-brand-700" : "text-zinc-600"}`}>
                  {shortWhen(c.lastMessageAt)}
                </time>
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className="truncate text-sm text-zinc-600">
                  {c.preview ? <>{c.lastFromMe ? "You: " : ""}<span translate="no">{c.preview.replace(/\s+/g, " ")}</span></> : "No messages"}
                </span>
                {c.unread > 0 && (
                  <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">
                    {c.unread}<span className="sr-only"> new messages</span>
                  </span>
                )}
              </span>
              <span className="mt-1 block text-xs text-zinc-600">
                {c.kind === "support" ? "StudyNest team" : enquiryLabel}
                {c.status === "closed" ? " · Closed" : ""}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
