"use client";

import { useState, useTransition } from "react";
import { recordSettlement } from "@/app/actions";
import type { Debt } from "@/lib/balances";
import { formatINR, toPaise, toRupeesString } from "@/lib/money";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/ui";

type Member = { id: number; name: string; isMe: boolean };
const label = (m?: Member) => (m ? (m.isMe ? "You" : m.name) : "?");

export function SettleForm({
  groupId,
  members,
  debts,
  today,
  initial,
}: {
  groupId: number;
  members: Member[];
  debts: Debt[];
  today: string;
  initial: { fromId: number; toId: number; amount?: number };
}) {
  const [fromId, setFromId] = useState(initial.fromId);
  const [toId, setToId] = useState(initial.toId);
  const [amount, setAmount] = useState(initial.amount ? toRupeesString(initial.amount) : "");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const byId = new Map(members.map((m) => [m.id, m]));
  const paise = toPaise(amount) ?? 0;
  const owed = debts.find((d) => d.fromId === fromId && d.toId === toId)?.amount ?? 0;

  const submit = () => {
    setError(undefined);
    start(async () => {
      const res = await recordSettlement({ groupId, fromId, toId, amount: paise, date });
      if (res?.error) setError(res.error);
    });
  };

  const picker = (value: number, set: (id: number) => void, exclude: number) => (
    <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          disabled={m.id === exclude}
          onClick={() => set(m.id)}
          className={`chip py-1.5 pl-1.5 disabled:opacity-30 ${value === m.id ? "chip-on" : "chip-off"}`}
        >
          <Avatar id={m.id} name={m.name} size={26} />
          {label(m)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="px-5 pb-40">
      {/* Visual: payer -> receiver */}
      <div className="mt-4 flex animate-rise items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-2">
          <Avatar id={fromId} name={byId.get(fromId)?.name ?? "?"} size={68} />
          <span className="text-sm font-medium">{label(byId.get(fromId))}</span>
        </div>
        <div className="flex flex-col items-center text-owed">
          <Icon name="chevron" className="h-8 w-8 animate-pulse" />
          <span className="text-[10px] font-semibold uppercase tracking-widest">paid</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Avatar id={toId} name={byId.get(toId)?.name ?? "?"} size={68} />
          <span className="text-sm font-medium">{label(byId.get(toId))}</span>
        </div>
      </div>

      <div className="mt-6 flex items-baseline justify-center">
        <span className="mr-1 text-3xl font-semibold text-muted">₹</span>
        <input
          inputMode="decimal"
          className="bg-transparent text-left text-[56px] font-bold leading-none tracking-tight outline-none placeholder:text-line"
          style={{ width: `${Math.min(Math.max(amount.length, 1), 9) + 0.3}ch` }}
          placeholder="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          aria-label="Amount"
        />
      </div>
      <p className="mt-1 text-center text-xs text-muted">
        {owed > 0 ? (
          <button type="button" className="text-owed" onClick={() => setAmount(toRupeesString(owed))}>
            {label(byId.get(fromId))} {byId.get(fromId)?.isMe ? "owe" : "owes"} {formatINR(owed)}, tap to fill
          </button>
        ) : (
          "Record a payment made outside the app (cash, UPI…)"
        )}
      </p>

      <div className="mt-6 flex justify-center">
        <input
          type="date"
          className="rounded-full border border-line bg-card-2 px-4 py-2 text-sm text-text outline-none"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Date"
        />
      </div>

      <p className="label mt-8">Who paid</p>
      {picker(fromId, setFromId, toId)}
      <p className="label mt-6">Who received</p>
      {picker(toId, setToId, fromId)}

      {debts.length > 0 && (
        <>
          <p className="label mt-8">Suggested</p>
          <div className="card divide-y divide-line overflow-hidden">
            {debts.map((d) => (
              <button
                key={`${d.fromId}-${d.toId}`}
                type="button"
                onClick={() => {
                  setFromId(d.fromId);
                  setToId(d.toId);
                  setAmount(toRupeesString(d.amount));
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-card-2"
              >
                <Avatar id={d.fromId} name={byId.get(d.fromId)?.name ?? "?"} size={28} />
                <span className="flex-1">
                  {label(byId.get(d.fromId))} → {label(byId.get(d.toId))}
                </span>
                <b>{formatINR(d.amount)}</b>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[440px] border-t border-line bg-ink/85 px-5 pb-5 pt-3 backdrop-blur-xl">
        {error && <p className="mb-2 text-center text-xs font-medium text-owe">{error}</p>}
        <button type="button" onClick={submit} disabled={pending || paise <= 0} className="btn-brand w-full text-lg">
          {pending ? "Saving…" : `Record ${paise > 0 ? formatINR(paise) : "payment"}`}
        </button>
      </div>
    </div>
  );
}
