"use client";
// Marks this team member as around for live chat (D-069) while the admin area is open
// and visible, and pops up a notice when a new chat message is waiting, or when a
// member has waited too long for a reply (D-073).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const EVERY = 60_000;
/** Minutes without a reply before the notice comes back, even after Dismiss. */
const SLOW_REPLY_MINUTES = 3;

export function StaffHeartbeat() {
  const [waiting, setWaiting] = useState(0);
  const [fresh, setFresh] = useState(false);
  const [waited, setWaited] = useState(0);
  const [dismissedAt, setDismissedAt] = useState(-1);
  const latest = useRef<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    async function beat() {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/staff/heartbeat", { method: "POST", cache: "no-store" });
          if (res.ok) {
            const d = (await res.json()) as { waiting: number; latest: number | null; waitedMinutes?: number };
            if (!stop) {
              // Only pop up for messages that arrived after the page opened.
              if (latest.current !== null && d.latest !== null && d.latest > latest.current) setFresh(true);
              latest.current = d.latest ?? latest.current ?? 0;
              setWaiting(d.waiting);
              setWaited(d.waitedMinutes ?? 0);
            }
          }
        } catch {
          // Try again next minute.
        }
      }
      if (!stop) timer = setTimeout(beat, EVERY);
    }
    void beat();
    const wake = () => document.visibilityState === "visible" && void beat();
    document.addEventListener("visibilitychange", wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  // Slow replies keep nudging: a dismissed notice comes back once more time passes.
  const slow = waiting > 0 && waited >= SLOW_REPLY_MINUTES && waited >= dismissedAt + SLOW_REPLY_MINUTES;
  if (waiting === 0 || (!fresh && !slow)) return null;
  const dismiss = () => {
    setFresh(false);
    setDismissedAt(waited);
  };
  return (
    <div role="region" aria-label="Chat alerts" aria-live="polite" className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-3 rounded-2xl border bg-surface p-4 shadow-xl print:hidden ${slow ? "border-amber-400" : "border-zinc-200"}`}>
      <span aria-hidden className={`mt-1 size-2.5 shrink-0 rounded-full ${slow ? "bg-amber-500" : "bg-brand-600"}`} />
      <div className="text-sm">
        <p className="font-semibold text-zinc-900">{slow ? `No Reply for ${waited} Minutes` : "New Chat Message"}</p>
        <p className="text-zinc-600">{waiting === 1 ? "A student or host is waiting for a reply." : `${waiting} chats are waiting for a reply.`}</p>
        <div className="mt-2 flex gap-3">
          <Link href="/admin/messages?show=unread" onClick={dismiss} className="font-semibold text-brand-700 hover:underline">Open Messages</Link>
          <button type="button" onClick={dismiss} className="text-zinc-600 hover:underline">Dismiss</button>
        </div>
      </div>
    </div>
  );
}
