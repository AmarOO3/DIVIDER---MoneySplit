import Link from "next/link";
import { notFound } from "next/navigation";
import { formatINR } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getGroupLedger, listFriends, sortActivity } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Icon } from "@/components/Icon";
import { ActivityRow } from "@/components/ActivityRow";
import { Avatar, EmptyState, NetLabel, SectionTitle, TopBar, displayName } from "@/components/ui";
import { DeleteSettlementButton, GroupMenu, MembersButton, SimplifyToggle } from "./GroupControls";

export default async function GroupPage({ params }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const { userId, isGuest } = await requireUser();
  const ledger = await getGroupLedger(userId, Number(id));
  if (!ledger) notFound();

  const { group, members, debts, net, totalSpent } = ledger;
  const me = { id: group.myMemberId };
  const people = new Map(members.map((p) => [p.id, p]));
  const feed = sortActivity([...ledger.expenses, ...ledger.settlements]);
  const myNet = net.get(me.id) ?? 0;
  const perm = { userId, createdBy: group.createdBy, isGuest };
  const info = {
    groupId: group.id,
    groupName: group.name,
    isAdmin: group.isAdmin,
    isGuest,
    inviteToken: group.inviteToken,
    members: ledger.activeMembers.map((m) => ({
      id: m.id,
      name: m.name,
      imageUrl: m.imageUrl,
      isMe: m.isMe,
      linked: m.userId !== null,
      isAdmin: m.userId === group.createdBy,
      net: net.get(m.id) ?? 0,
    })),
  };

  // Group the feed by month for section headers.
  const months = new Map<string, typeof feed>();
  for (const item of feed) {
    const key = new Date(`${item.date}T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" });
    if (!months.has(key)) months.set(key, []);
    months.get(key)!.push(item);
  }

  return (
    <main>
      <AutoRefresh />
      <TopBar back="/groups" right={<GroupMenu info={info} friends={await listFriends(userId, group.id)} />} />

      {/* Hero */}
      <section className="relative -mt-2 flex animate-rise flex-col items-center px-5 text-center">
        <div className="pointer-events-none absolute top-0 h-40 w-64 rounded-full bg-brand/20 blur-3xl" />
        <span className="relative flex h-24 w-24 items-center justify-center rounded-[30px] bg-gradient-to-br from-card-2 to-line text-6xl ring-1 ring-line">
          {group.emoji}
        </span>
        <h1 className="relative mt-4 text-[28px] font-bold leading-tight">{group.name}</h1>
        <MembersButton info={info} />
        <NetLabel net={myNet} className="relative mt-3 text-lg" />
      </section>

      <div className="mt-6 grid grid-cols-3 gap-2.5 px-5">
        <Link href={`/groups/${group.id}/expense/new`} className="btn-brand col-span-2">
          <Icon name="plus" /> Add expense
        </Link>
        <Link href={`/groups/${group.id}/settle`} className="btn-ghost">
          <Icon name="swap" className="h-4 w-4" /> Settle
        </Link>
      </div>

      <div className="mx-5 mt-3 grid grid-cols-2 gap-2.5 text-center">
        <div className="card px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Total spent</p>
          <p className="mt-0.5 text-lg font-bold">{formatINR(totalSpent)}</p>
        </div>
        <div className="card px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Your share</p>
          <p className="mt-0.5 text-lg font-bold">
            {formatINR(
              ledger.expenses.reduce(
                (a, e) => a + (e.shares.find((s) => s.personId === me.id)?.amount ?? 0),
                0,
              ),
            )}
          </p>
        </div>
      </div>

      {/* Who owes whom */}
      <SectionTitle action={<SimplifyToggle groupId={group.id} on={group.simplify} canToggle={can("toggleSimplify", perm)} />}>Balances</SectionTitle>
      {debts.length === 0 ? (
        <p className="mx-5 rounded-3xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
          {feed.length === 0 ? "No expenses yet." : "Everyone is settled up 🎉"}
        </p>
      ) : (
        <div className="card mx-5 divide-y divide-line overflow-hidden">
          {debts.map((d) => {
            const from = people.get(d.fromId)!;
            const to = people.get(d.toId)!;
            const mine = d.fromId === me.id || d.toId === me.id;
            return (
              <div key={`${d.fromId}-${d.toId}`} className="flex items-center gap-3 px-4 py-3">
                <div className="flex items-center">
                  <Avatar id={from.id} name={from.name} imageUrl={from.imageUrl} size={34} />
                  <Icon name="chevron" className="mx-0.5 h-4 w-4 text-muted" />
                  <Avatar id={to.id} name={to.name} imageUrl={to.imageUrl} size={34} />
                </div>
                <p className="min-w-0 flex-1 text-sm">
                  <b className="font-semibold">{displayName(from)}</b>
                  <span className="text-muted"> {from.isMe ? "owe" : "owes"} </span>
                  <b className="font-semibold">{to.isMe ? "you" : to.name}</b>
                </p>
                <div className="text-right">
                  <p className={`font-bold ${mine ? (d.toId === me.id ? "text-owed" : "text-owe") : ""}`}>
                    {formatINR(d.amount)}
                  </p>
                  <Link
                    href={`/groups/${group.id}/settle?from=${d.fromId}&to=${d.toId}&amount=${d.amount}`}
                    className="text-[11px] font-semibold text-brand"
                  >
                    Settle up →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Expenses feed */}
      {feed.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            emoji="🧾"
            title="No expenses yet"
            body="Add the first bill and Divider will keep track of who owes whom."
          />
        </div>
      ) : (
        [...months].map(([month, items]) => (
          <div key={month}>
            <SectionTitle>{month}</SectionTitle>
            <div className="card mx-5 divide-y divide-line overflow-hidden">
              {items.map((item) => (
                <ActivityRow
                  key={`${item.kind}-${item.id}`}
                  item={item}
                  people={people}
                  meId={me.id}
                  viewerId={userId}
                  extra={
                    item.kind === "settlement" &&
                    can("deleteEntry", { ...perm, entryCreatedBy: item.createdBy }) ? (
                      <DeleteSettlementButton id={item.id} />
                    ) : undefined
                  }
                />
              ))}
            </div>
          </div>
        ))
      )}
    </main>
  );
}
