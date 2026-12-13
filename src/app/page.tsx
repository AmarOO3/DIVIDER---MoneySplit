import Link from "next/link";
import { formatINR } from "@/lib/money";
import { redirect } from "next/navigation";
import { getGroupSummaries, getOverview, getPeopleMap, getRecentActivity } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { AutoRefresh } from "@/components/AutoRefresh";
import { DemoBanner } from "@/components/DemoBanner";
import { Icon } from "@/components/Icon";
import { ActivityRow } from "@/components/ActivityRow";
import { Avatar, AvatarStack, EmptyState, NetLabel, SectionTitle } from "@/components/ui";

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default async function HomePage() {
  const { userId, profile, isGuest } = await requireUser();
  if (!profile.onboarded && !isGuest) redirect("/setup");
  const { owedToMe, iOwe, net, friends } = getOverview(userId);
  const groups = getGroupSummaries(userId);
  const activity = getRecentActivity(userId, 6);
  const people = getPeopleMap(userId);
  const open = friends.filter((f) => f.net !== 0);

  return (
    <main>
      <AutoRefresh />
      {/* Header */}
      <header className="flex items-center justify-between px-5 pt-6">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-brand">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" /> Divider
          </p>
          <h1 className="mt-1 text-[26px] font-bold leading-tight">
            {greeting()}
            {profile.name !== "You" ? `, ${profile.name.split(" ")[0]}` : ""}
          </h1>
        </div>
        <Link href="/me" className="press">
          <Avatar id={profile.avatarId} name={profile.name === "You" ? "Me" : profile.name} imageUrl={profile.imageUrl} size={44} />
        </Link>
      </header>

      {isGuest && <DemoBanner />}

      {/* Hero balance card */}
      <section className="relative mx-5 mt-6 animate-rise overflow-hidden rounded-[28px] bg-gradient-to-br from-brand via-[#ff4d4d] to-brand-2 p-6 shadow-[0_30px_60px_-25px_rgb(255_59_92/0.8)]">
        <div className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-8 h-40 w-40 rounded-full bg-black/20 blur-2xl" />
        <p className="relative text-sm font-medium text-white/80">
          {net === 0 ? "You're all settled up" : net > 0 ? "Overall, you are owed" : "Overall, you owe"}
        </p>
        <p className="relative mt-1 text-[44px] font-bold leading-none tracking-tight text-white">
          {formatINR(Math.abs(net))}
        </p>
        <div className="relative mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-black/20 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">You get back</p>
            <p className="mt-0.5 text-lg font-semibold text-white">{formatINR(owedToMe)}</p>
          </div>
          <div className="rounded-2xl bg-black/20 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">You pay back</p>
            <p className="mt-0.5 text-lg font-semibold text-white">{formatINR(iOwe)}</p>
          </div>
        </div>
      </section>

      {/* Quick actions */}
      <div className="no-scrollbar mt-5 flex gap-2.5 overflow-x-auto px-5">
        <Link href="/groups/new" className="chip chip-off">
          <Icon name="groups" className="h-4 w-4" /> New group
        </Link>
        <Link href="/friends" className="chip chip-off">
          <Icon name="swap" className="h-4 w-4" /> Settle up
        </Link>
      </div>

      {/* Balances with people */}
      {open.length > 0 && (
        <>
          <SectionTitle action={<Link href="/friends" className="text-xs font-semibold text-brand">See all</Link>}>
            Balances
          </SectionTitle>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-5 pb-1">
            {open.map((f, i) => (
              <Link
                key={f.key}
                href={`/friends#p${f.person.id}`}
                className="card press flex w-[132px] shrink-0 animate-rise flex-col items-center px-3 py-4 text-center"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <Avatar id={f.person.id} name={f.person.name} imageUrl={f.person.imageUrl} size={48} />
                <p className="mt-2 w-full truncate text-sm font-semibold">{f.person.name}</p>
                <p className={`mt-0.5 text-xs ${f.net > 0 ? "text-owed" : "text-owe"}`}>
                  {f.net > 0 ? "owes you" : "you owe"}
                </p>
                <p className={`text-base font-bold ${f.net > 0 ? "text-owed" : "text-owe"}`}>
                  {formatINR(Math.abs(f.net))}
                </p>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* Groups */}
      <SectionTitle action={<Link href="/groups" className="text-xs font-semibold text-brand">See all</Link>}>
        Your groups
      </SectionTitle>
      {groups.length === 0 ? (
        <EmptyState
          emoji="🍽️"
          title="No groups yet"
          body="Make a group for your flat, a trip or a dinner, then start adding expenses."
          action={
            <Link href="/groups/new" className="btn-brand">
              <Icon name="plus" /> Create a group
            </Link>
          }
        />
      ) : (
        <div className="space-y-3 px-5">
          {groups.slice(0, 4).map((g, i) => (
            <Link
              key={g.id}
              href={`/groups/${g.id}`}
              className="card press flex animate-rise items-center gap-4 p-4"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-card-2 text-3xl">
                {g.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{g.name}</p>
                <NetLabel net={g.myNet} className="text-sm" />
              </div>
              <AvatarStack people={g.members} size={26} />
            </Link>
          ))}
        </div>
      )}

      {/* Recent activity */}
      {activity.length > 0 && (
        <>
          <SectionTitle>Recent activity</SectionTitle>
          <div className="card mx-5 divide-y divide-line overflow-hidden">
            {activity.map((a) => (
              <ActivityRow key={`${a.kind}-${a.id}`} item={a} people={people} meId={a.myMemberId} showGroup />
            ))}
          </div>
        </>
      )}

      {/* Floating add button */}
      {groups.length > 0 && (
        <Link
          href="/expense/new"
          className="btn-brand fixed bottom-28 left-1/2 z-30 -translate-x-1/2 animate-pop rounded-full px-6"
          aria-label="Add expense"
        >
          <Icon name="plus" /> Add expense
        </Link>
      )}
    </main>
  );
}
