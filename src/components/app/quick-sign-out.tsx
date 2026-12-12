"use client";
// "Sign out" in the account menu, with a small "Sign out?" check so a stray tap doesn't
// end someone's session.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { authClient } from "@/modules/auth/client";
import { Icon } from "./icons";

export function QuickSignOut({ className = "" }: { className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    await authClient.signOut();
    dialog.current?.close();
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-zinc-700 hover:bg-red-50 hover:text-red-700 ${className}`}
      >
        <Icon name="logout" className="size-[18px]" />
        Sign Out
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="sign-out-title"
        className="m-auto w-[min(92vw,22rem)] rounded-2xl border border-zinc-200 bg-surface p-6 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50"
      >
        <h2 id="sign-out-title" className="font-display text-lg font-bold">Sign out?</h2>
        <p className="mt-1 text-sm text-zinc-600">You&apos;ll need your password and sign-in code to come back in.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-full px-4 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-300 hover:bg-zinc-50" autoFocus>
            Cancel
          </button>
          <button type="button" onClick={signOut} disabled={pending} className="rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
            {pending ? "Signing Out…" : "Yes, Sign Out"}
          </button>
        </div>
      </dialog>
    </>
  );
}
