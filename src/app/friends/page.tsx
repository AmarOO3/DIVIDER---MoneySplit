import Link from "next/link";
import { formatINR } from "@/lib/money";
import { getOverview } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { Avatar, EmptyState, TopBar } from "@/components/ui";

export default async function FriendsPage() {
  const { userId } = await requireUser();
  const { friends, owedToMe, iOwe } = await getOverview(userId);

  return (
    <main>
      <TopBar title={<span className="text-2xl font-bold">Friends</span>} />

      <div className="mx-5 mt-2 grid grid-cols-2 gap-2.5">
        <div className="card animate-rise border-owed/25 bg-owed/5 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-owed/80">Owed to you</p>
          <p className="mt-0.5 text-xl font-bold text-owed">{formatINR(owedToMe)}</p>
        </div>
        <div className="card animate-rise border-owe/25 bg-owe/5 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-owe/80">You owe</p>
          <p className="mt-0.5 text-xl font-bold text-owe">{formatINR(iOwe)}</p>
        </div>
      </div>

      {friends.length === 0 ? (
        <div className="mt-6">
          <EmptyState emoji="👋" title="No friends yet" body="People you add to groups show up here with your balance." />
        </div>
      ) : (
        <div className="mt-5 space-y-3 px-5">
          {friends.map((f, i) => (
            <div
              key={f.key}
              id={`p${f.person.id}`}
              className="card animate-rise scroll-mt-20 p-4"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-center gap-3">
                <Avatar id={f.person.id} name={f.person.name} imageUrl={f.person.imageUrl} size={46} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {f.person.name}
                    {!f.person.userId && <span className="ml-1.5 text-[11px] font-normal text-muted">not joined</span>}
                  </p>
                  <p className={`text-sm ${f.net > 0 ? "text-owed" : f.net < 0 ? "text-owe" : "text-muted"}`}>
                    {f.net > 0 ? "owes you" : f.net < 0 ? "you owe" : "settled up"}
                  </p>
                </div>
                {f.net !== 0 && (
                  <p className={`text-lg font-bold ${f.net > 0 ? "text-owed" : "text-owe"}`}>
                    {formatINR(Math.abs(f.net))}
                  </p>
                )}
              </div>
              {f.byGroup.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-line pt-3">
                  {f.byGroup.map((b) => (
                    <Link
                      key={b.group.id}
                      href={`/groups/${b.group.id}/settle?${new URLSearchParams(
                        b.net > 0
                          ? { from: String(b.memberId), to: String(b.group.myMemberId), amount: String(b.net) }
                          : { from: String(b.group.myMemberId), to: String(b.memberId), amount: String(-b.net) },
                      )}`}
                      className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-card-2"
                    >
                      <span>{b.group.emoji}</span>
                      <span className="flex-1 truncate text-muted">{b.group.name}</span>
                      <span className={b.net > 0 ? "text-owed" : "text-owe"}>{formatINR(Math.abs(b.net))}</span>
                      <span className="text-xs font-semibold text-brand">Settle →</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
