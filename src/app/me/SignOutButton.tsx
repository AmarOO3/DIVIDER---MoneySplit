"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/components/Icon";

export function SignOutButton({ isGuest }: { isGuest: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        if (isGuest && !confirm("Leave the demo? Your demo changes won't be kept.")) return;
        setPending(true);
        await authClient.signOut();
        router.replace("/welcome");
        router.refresh();
      }}
      className="flex w-full items-center gap-3 px-4 py-4 text-left text-brand hover:bg-card-2"
    >
      <Icon name="back" className="h-5 w-5" />
      <span className="flex-1 font-medium">{pending ? "Signing out…" : isGuest ? "Leave demo" : "Sign out"}</span>
    </button>
  );
}
