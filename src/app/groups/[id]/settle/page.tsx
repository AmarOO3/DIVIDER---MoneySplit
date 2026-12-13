import { notFound } from "next/navigation";
import { getGroupLedger } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { TopBar } from "@/components/ui";
import { SettleForm } from "./SettleForm";

export default async function SettlePage({ params, searchParams }: PageProps<"/groups/[id]/settle">) {
  const { id } = await params;
  const sp = await searchParams;
  const { userId } = await requireUser();
  const ledger = await getGroupLedger(userId, Number(id));
  if (!ledger) notFound();
  const me = { id: ledger.group.myMemberId };

  const num = (v: string | string[] | undefined) => (typeof v === "string" && v ? Number(v) : undefined);
  const first = ledger.debts.find((d) => d.fromId === me.id || d.toId === me.id) ?? ledger.debts[0];

  return (
    <main>
      <TopBar back={`/groups/${ledger.group.id}`} title={<span>Settle up · {ledger.group.emoji} {ledger.group.name}</span>} />
      <SettleForm
        groupId={ledger.group.id}
        members={ledger.activeMembers}
        debts={ledger.debts}
        today={todayISO()}
        initial={{
          fromId: num(sp.from) ?? first?.fromId ?? me.id,
          toId: num(sp.to) ?? first?.toId ?? ledger.members.find((m) => !m.isMe)?.id ?? me.id,
          amount: num(sp.amount) ?? first?.amount,
        }}
      />
    </main>
  );
}
