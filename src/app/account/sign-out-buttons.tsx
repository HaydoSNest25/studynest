"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SecondaryButton } from "@/components/form";
import { authClient } from "@/modules/auth/client";

export function SignOutButtons() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setPending(true);
    await action();
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-3">
      <SecondaryButton disabled={pending} onClick={() => run(() => authClient.signOut())}>
        Sign out
      </SecondaryButton>
      <SecondaryButton
        disabled={pending}
        onClick={() => run(async () => (await authClient.revokeSessions(), authClient.signOut()))}
      >
        Sign out on all devices
      </SecondaryButton>
    </div>
  );
}
