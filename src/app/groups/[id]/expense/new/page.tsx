import { notFound } from "next/navigation";
import { getGroupLedger } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { ExpenseForm } from "@/components/ExpenseForm";
import { TopBar } from "@/components/ui";

export default async function NewExpensePage({ params }: PageProps<"/groups/[id]/expense/new">) {
  const { id } = await params;
  const { userId } = await requireUser();
  const ledger = await getGroupLedger(userId, Number(id));
  if (!ledger) notFound();
  const { group } = ledger;

  return (
    <main>
      <TopBar back={`/groups/${group.id}`} title={<span>{group.emoji} {group.name}</span>} />
      <ExpenseForm groupId={group.id} members={ledger.activeMembers} meId={group.myMemberId} today={todayISO()} />
    </main>
  );
}
