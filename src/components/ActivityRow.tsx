import Link from "next/link";
import { formatINR } from "@/lib/money";
import type { ExpenseRow, Person, SettlementRow } from "@/lib/queries";
import { Icon } from "./Icon";
import { displayName, formatDay } from "./ui";

type Item = (ExpenseRow | SettlementRow) & { groupName?: string; groupEmoji?: string };

const name = (people: Map<number, Person>, id: number) => {
  const p = people.get(id);
  return p ? displayName(p) : "Someone";
};

export function ActivityRow({
  item,
  people,
  meId,
  showGroup = false,
  extra,
  viewerId,
}: {
  item: Item;
  people: Map<number, Person>;
  meId: number;
  showGroup?: boolean;
  /** Rendered at the end of settlement rows (e.g. a delete button). */
  extra?: React.ReactNode;
  /** When set, entries added by someone else say who added them. */
  viewerId?: string;
}) {
  const addedBy =
    viewerId && item.createdBy && item.createdBy !== viewerId && item.createdByName
      ? ` · added by ${item.createdByName.split(" ")[0]}`
      : "";
  const { day, month } = formatDay(item.date);
  const dateBadge = (
    <div className="flex w-10 shrink-0 flex-col items-center leading-none">
      <span className="text-[10px] font-semibold tracking-wider text-muted">{month}</span>
      <span className="mt-1 text-lg font-bold">{day}</span>
    </div>
  );

  if (item.kind === "settlement") {
    const involvesMe = item.fromId === meId || item.toId === meId;
    return (
      <div className="flex items-center gap-3 px-4 py-3.5">
        {dateBadge}
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-owed/15 text-owed">
          <Icon name="swap" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {name(people, item.fromId)} paid {item.toId === meId ? "you" : name(people, item.toId)}
          </p>
          <p className="truncate text-xs text-muted">
            {showGroup && item.groupName ? `${item.groupEmoji} ${item.groupName} · ` : ""}Settle up{addedBy}
          </p>
        </div>
        <p className={`text-sm font-semibold ${involvesMe ? "text-owed" : "text-muted"}`}>
          {formatINR(item.amount)}
        </p>
        {extra}
      </div>
    );
  }

  const paidByMe = item.payers.find((p) => p.personId === meId)?.amount ?? 0;
  const myShare = item.shares.find((s) => s.personId === meId)?.amount ?? 0;
  const diff = paidByMe - myShare;
  const payerText =
    item.payers.length === 1
      ? `${name(people, item.payers[0].personId)} paid ${formatINR(item.amount)}`
      : `${item.payers.length} people paid ${formatINR(item.amount)}`;

  return (
    <Link href={`/expenses/${item.id}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-card-2">
      {dateBadge}
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-card-2 text-brand">
        <Icon name="receipt" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{item.description}</p>
        <p className="truncate text-xs text-muted">
          {showGroup && item.groupName ? `${item.groupEmoji} ${item.groupName} · ` : ""}
          {payerText}
          {addedBy}
        </p>
      </div>
      <div className="text-right">
        {diff === 0 ? (
          <p className="text-xs text-muted">{paidByMe || myShare ? "no balance" : "not involved"}</p>
        ) : (
          <>
            <p className={`text-[11px] ${diff > 0 ? "text-owed" : "text-owe"}`}>
              {diff > 0 ? "you lent" : "you borrowed"}
            </p>
            <p className={`text-sm font-semibold ${diff > 0 ? "text-owed" : "text-owe"}`}>
              {formatINR(Math.abs(diff))}
            </p>
          </>
        )}
      </div>
    </Link>
  );
}
