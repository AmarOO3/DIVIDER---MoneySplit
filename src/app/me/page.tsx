import Link from "next/link";
import { getOverview, listGroups } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { formatINR } from "@/lib/money";
import { Icon } from "@/components/Icon";
import { DemoBanner } from "@/components/DemoBanner";
import { Avatar, TopBar } from "@/components/ui";
import { RenameForm } from "./RenameForm";
import { SignOutButton } from "./SignOutButton";

export default async function MePage() {
  const { userId, profile: me, email, isGuest } = await requireUser();
  const { owedToMe, iOwe, friends } = await getOverview(userId);
  const stats = [
    { label: "Groups", value: String((await listGroups(userId)).length) },
    { label: "Friends", value: String(friends.length) },
    { label: "Net", value: formatINR(owedToMe - iOwe) },
  ];

  return (
    <main>
      <TopBar title={<span className="text-2xl font-bold">You</span>} />
      {isGuest && <DemoBanner />}

      <section className="mt-4 flex animate-rise flex-col items-center px-5">
        <Avatar id={me.avatarId} name={me.name === "You" ? "Me" : me.name} imageUrl={me.imageUrl} size={96} />
        <p className="mt-3 text-2xl font-bold">{me.name}</p>
        <p className="text-sm text-muted">{isGuest ? "Guest demo account" : email}</p>
        <div className="mt-6 grid w-full grid-cols-3 gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="card px-3 py-3 text-center">
              <p className="text-lg font-bold">{s.value}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-5 mt-8">
        <RenameForm current={me.name === "You" ? "" : me.name} />
      </div>

      <div className="card mx-5 mt-8 divide-y divide-line overflow-hidden">
        <Link href="/welcome?replay=1" className="flex items-center gap-3 px-4 py-4 hover:bg-card-2">
          <Icon name="sparkle" className="h-5 w-5 text-brand" />
          <span className="flex-1 font-medium">Replay the tutorial</span>
          <Icon name="chevron" className="h-4 w-4 text-muted" />
        </Link>
        <SignOutButton isGuest={isGuest} />
      </div>

      <p className="mx-5 mt-8 text-center text-xs text-muted">
        Divider · no ads, no daily limits. Only people in a group can see it.
      </p>
    </main>
  );
}
