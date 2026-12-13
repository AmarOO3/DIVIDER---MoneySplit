import { notFound } from "next/navigation";
import { getExpense, getGroupLedger } from "@/lib/queries";
import { can } from "@/lib/permissions";
import { formatINR } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { ExpenseForm } from "@/components/ExpenseForm";
import { Avatar, TopBar, displayName, formatDay } from "@/components/ui";

const SPLIT_LABEL = {
  equal: "Split equally",
  exact: "Exact amounts",
  percent: "By percentage",
  shares: "By shares",
  itemized: "Itemized bill",
} as const;

export default async function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const { userId } = await requireUser();
  const expense = await getExpense(userId, Number(id));
  if (!expense) notFound();
  const ledger = (await getGroupLedger(userId, expense.groupId))!;
  const { group } = ledger;
  const editable = can("editEntry", { userId, createdBy: group.createdBy, entryCreatedBy: expense.createdBy });

  // People in this expense who have since left still need to show up in the form.
  const involved = new Set([...expense.payers, ...expense.shares].map((s) => s.personId));
  const formMembers = ledger.members.filter((m) => !m.left || involved.has(m.id));
  const byId = new Map(ledger.members.map((m) => [m.id, m]));
  const payer = byId.get(expense.payers[0]?.personId ?? -1);

  if (!editable) {
    const { day, month } = formatDay(expense.date);
    return (
      <main>
        <TopBar back={`/groups/${group.id}`} title={<span>{group.emoji} {group.name}</span>} />
        <section className="mx-5 mt-2 animate-rise">
          <div className="card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {day} {month} · {SPLIT_LABEL[expense.splitType]}
            </p>
            <h1 className="mt-1 text-2xl font-bold">{expense.description}</h1>
            <p className="mt-1 text-[40px] font-bold leading-none tracking-tight">{formatINR(expense.amount)}</p>
            <p className="mt-3 text-sm text-muted">
              {payer ? `${displayName(payer)} paid` : "Paid"}
              {expense.createdByName ? ` · added by ${expense.createdByName}` : ""}
            </p>
          </div>

          <p className="label mt-6">Who owes what</p>
          <div className="card divide-y divide-line overflow-hidden">
            {expense.shares.map((s) => {
              const p = byId.get(s.personId);
              return (
                <div key={s.personId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar id={s.personId} name={p?.name ?? "?"} imageUrl={p?.imageUrl} size={34} />
                  <span className="flex-1 font-medium">{p ? displayName(p) : "Someone"}</span>
                  <span className="font-semibold">{formatINR(s.amount)}</span>
                </div>
              );
            })}
          </div>

          <p className="mt-6 rounded-2xl bg-card-2 px-4 py-3 text-center text-sm text-muted">
            Only {expense.createdByName ?? "the person who added this"} or the group admin can edit this expense.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main>
      <TopBar back={`/groups/${group.id}`} title={<span>Edit · {group.emoji} {group.name}</span>} />
      <ExpenseForm
        groupId={group.id}
        members={formMembers}
        meId={group.myMemberId}
        today={todayISO()}
        initial={{
          id: expense.id,
          description: expense.description,
          amount: expense.amount,
          payerId: expense.payers[0]?.personId ?? group.myMemberId,
          date: expense.date,
          split: expense.splitInput,
        }}
      />
    </main>
  );
}
