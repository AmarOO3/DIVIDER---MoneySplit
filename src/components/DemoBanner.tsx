import Link from "next/link";
import { Icon } from "./Icon";

/** Shown to guest-demo accounts: explains the data is temporary and offers real sign-in. */
export function DemoBanner() {
  return (
    <div className="mx-5 mt-4 flex animate-rise items-center gap-3 rounded-2xl border border-brand-2/30 bg-brand-2/10 px-4 py-3">
      <Icon name="sparkle" className="h-5 w-5 shrink-0 text-brand-2" />
      <p className="flex-1 text-xs leading-snug text-text/85">
        <b className="font-semibold text-text">Demo mode.</b> Play around freely. This data deletes itself in 24 hours.
      </p>
      <Link href="/welcome?signin=1" className="shrink-0 text-xs font-semibold text-brand">
        Sign up →
      </Link>
    </div>
  );
}
