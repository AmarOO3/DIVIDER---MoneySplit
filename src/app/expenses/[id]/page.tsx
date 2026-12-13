import { notFound } from "next/navigation";
import { getExpense, getGroup, getMembers } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { ExpenseForm } from "@/components/ExpenseForm";
import { TopBar } from "@/components/ui";

export default async function EditExpensePage({ params }: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const { userId, me } = await requireUser();
  const expense = getExpense(userId, Number(id));
  if (!expense) notFound();
  const group = getGroup(userId, expense.groupId)!;

  return (
    <main>
      <TopBar back={`/groups/${group.id}`} title={<span>Edit · {group.emoji} {group.name}</span>} />
      <ExpenseForm
        groupId={group.id}
        members={getMembers(group.id)}
        meId={me.id}
        today={todayISO()}
        initial={{
          id: expense.id,
          description: expense.description,
          amount: expense.amount,
          payerId: expense.payers[0]?.personId ?? me.id,
          date: expense.date,
          split: expense.splitInput,
        }}
      />
    </main>
  );
}
