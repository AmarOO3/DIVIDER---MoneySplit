import { notFound } from "next/navigation";
import { getGroup, getMembers } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { ExpenseForm } from "@/components/ExpenseForm";
import { TopBar } from "@/components/ui";

export default async function NewExpensePage({ params }: PageProps<"/groups/[id]/expense/new">) {
  const { id } = await params;
  const { userId, me } = await requireUser();
  const group = getGroup(userId, Number(id));
  if (!group) notFound();

  return (
    <main>
      <TopBar back={`/groups/${group.id}`} title={<span>{group.emoji} {group.name}</span>} />
      <ExpenseForm groupId={group.id} members={getMembers(group.id)} meId={me.id} today={todayISO()} />
    </main>
  );
}
