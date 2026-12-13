import Link from "next/link";
import { getGroupSummaries } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { AvatarStack, EmptyState, NetLabel, TopBar } from "@/components/ui";

export default async function GroupsPage() {
  const { userId } = await requireUser();
  const groups = await getGroupSummaries(userId);

  return (
    <main>
      <TopBar
        title={<span className="text-2xl font-bold">Groups</span>}
        right={
          <Link href="/groups/new" className="btn-ghost press px-3 py-2 text-sm">
            <Icon name="plus" className="h-4 w-4" /> New
          </Link>
        }
      />
      {groups.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            emoji="🧳"
            title="Start your first group"
            body="Trips, flatmates, office lunches. Everyone's balance stays in one place."
            action={
              <Link href="/groups/new" className="btn-brand">
                <Icon name="plus" /> Create a group
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-2 space-y-3 px-5">
          {groups.map((g, i) => (
            <Link
              key={g.id}
              href={`/groups/${g.id}`}
              className="card press block animate-rise overflow-hidden"
              style={{ animationDelay: `${i * 50}ms` }}
            >
              <div className="flex items-center gap-4 p-4">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-card-2 to-line text-4xl">
                  {g.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-semibold">{g.name}</p>
                  <NetLabel net={g.myNet} className="text-sm" />
                </div>
                <Icon name="chevron" className="h-5 w-5 text-muted" />
              </div>
              <div className="flex items-center justify-between border-t border-line/70 bg-card-2/40 px-4 py-2.5">
                <AvatarStack people={g.members} size={24} />
                <span className="text-xs text-muted">
                  {g.members.length} people · {g.expenseCount} expense{g.expenseCount === 1 ? "" : "s"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
