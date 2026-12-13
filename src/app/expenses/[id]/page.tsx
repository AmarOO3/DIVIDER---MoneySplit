import { notFound } from "next/navigation";
import { getExpense, getGroup, getMe, getMembers } from "@/lib/queries";
import { todayISO } from "@/lib/dates";
import { ExpenseForm } from "@/components/ExpenseForm";
import { TopBar } from "@/components/ui";

export default async function EditExpensePage({ params }: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  const expense = getExpense(Number(id));
  if (!expense) notFound();
  const group = getGroup(expense.groupId)!;

  return (
    <main>
      <TopBar back={`/groups/${group.id}`} title={<span>Edit · {group.emoji} {group.name}</span>} />
      <ExpenseForm
        groupId={group.id}
        members={getMembers(group.id)}
        meId={getMe().id}
        today={todayISO()}
        initial={{
          id: expense.id,
          description: expense.description,
          amount: expense.amount,
          payerId: expense.payers[0]?.personId ?? getMe().id,
          date: expense.date,
          split: expense.splitInput,
        }}
      />
    </main>
  );
}
