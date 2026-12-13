import Link from "next/link";
import { redirect } from "next/navigation";
import { getGroupSummaries } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { AvatarStack, EmptyState, TopBar } from "@/components/ui";

/** "Add expense" from Home: pick which group it belongs to. */
export default async function PickGroupPage() {
  const { userId } = await requireUser();
  const groups = await getGroupSummaries(userId);
  if (groups.length === 1) redirect(`/groups/${groups[0].id}/expense/new`);

  return (
    <main>
      <TopBar back="/" title="Add expense to…" />
      {groups.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            emoji="🧾"
            title="Make a group first"
            body="Expenses live inside groups, so create one to get started."
            action={<Link href="/groups/new" className="btn-brand"><Icon name="plus" /> Create a group</Link>}
          />
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-3 px-5">
          {groups.map((g, i) => (
            <Link
              key={g.id}
              href={`/groups/${g.id}/expense/new`}
              className="card press flex animate-rise flex-col items-start p-4"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <span className="text-4xl">{g.emoji}</span>
              <p className="mt-3 w-full truncate font-semibold">{g.name}</p>
              <div className="mt-2"><AvatarStack people={g.members} size={22} /></div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
