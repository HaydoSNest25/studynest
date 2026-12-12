"use client";
// Marks this team member as around for live chat (D-069) while the admin area is open
// and visible, and pops up a notice when a new chat message is waiting.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const EVERY = 60_000;

export function StaffHeartbeat() {
  const [waiting, setWaiting] = useState(0);
  const [fresh, setFresh] = useState(false);
  const latest = useRef<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    async function beat() {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/staff/heartbeat", { method: "POST", cache: "no-store" });
          if (res.ok) {
            const d = (await res.json()) as { waiting: number; latest: number | null };
            if (!stop) {
              // Only pop up for messages that arrived after the page opened.
              if (latest.current !== null && d.latest !== null && d.latest > latest.current) setFresh(true);
              latest.current = d.latest ?? latest.current ?? 0;
              setWaiting(d.waiting);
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

  if (!fresh || waiting === 0) return null;
  return (
    <div role="status" className="fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-zinc-200 bg-surface p-4 shadow-xl print:hidden">
      <span aria-hidden className="mt-1 size-2.5 shrink-0 rounded-full bg-brand-600" />
      <div className="text-sm">
        <p className="font-semibold text-zinc-900">New chat message</p>
        <p className="text-zinc-600">{waiting === 1 ? "A student or host is waiting for a reply." : `${waiting} chats are waiting for a reply.`}</p>
        <div className="mt-2 flex gap-3">
          <Link href="/admin/messages?show=unread" onClick={() => setFresh(false)} className="font-semibold text-brand-700 hover:underline">Open Messages</Link>
          <button type="button" onClick={() => setFresh(false)} className="text-zinc-600 hover:underline">Dismiss</button>
        </div>
      </div>
    </div>
  );
}
