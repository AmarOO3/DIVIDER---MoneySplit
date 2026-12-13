"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteExpense, saveExpense } from "@/app/actions";
import { formatINR, toPaise, toRupeesString } from "@/lib/money";
import { computeShares, SplitError, type SplitInput, type SplitType } from "@/lib/splits";
import { Icon } from "./Icon";
import { Avatar } from "./ui";

type Member = { id: number; name: string; isMe: boolean };
type Item = { key: number; name: string; price: string; personIds: number[] };

export type ExpenseFormInitial = {
  id: number;
  description: string;
  amount: number;
  payerId: number;
  date: string;
  split: SplitInput;
};

const TABS: { type: SplitType; label: string; hint: string }[] = [
  { type: "equal", label: "Equally", hint: "Split evenly between the people you pick" },
  { type: "exact", label: "Exact ₹", hint: "Enter exactly how much each person owes" },
  { type: "percent", label: "Percent", hint: "Each person pays a percentage" },
  { type: "shares", label: "Shares", hint: "Split by ratio, e.g. 2 shares vs 1" },
  { type: "itemized", label: "Items", hint: "Add bill items and who had each one" },
];

const label = (m: Member) => (m.isMe ? "You" : m.name);

export function ExpenseForm({
  groupId,
  members,
  meId,
  today,
  initial,
}: {
  groupId: number;
  members: Member[];
  meId: number;
  today: string;
  initial?: ExpenseFormInitial;
}) {
  const allIds = useMemo(() => members.map((m) => m.id), [members]);
  const init = initial?.split;

  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial ? toRupeesString(initial.amount) : "");
  const [date, setDate] = useState(initial?.date ?? today);
  const [payerId, setPayerId] = useState(initial?.payerId ?? meId);
  const [type, setType] = useState<SplitType>(init?.type ?? "equal");

  const [equalIds, setEqualIds] = useState<number[]>(init?.type === "equal" ? init.personIds : allIds);
  const [exact, setExact] = useState<Record<number, string>>(
    init?.type === "exact"
      ? Object.fromEntries(init.entries.map((e) => [e.personId, toRupeesString(e.amount)]))
      : {},
  );
  const [percent, setPercent] = useState<Record<number, string>>(
    init?.type === "percent" ? Object.fromEntries(init.entries.map((e) => [e.personId, String(e.percent)])) : {},
  );
  const [shares, setShares] = useState<Record<number, string>>(
    init?.type === "shares"
      ? Object.fromEntries(init.entries.map((e) => [e.personId, String(e.shares)]))
      : Object.fromEntries(allIds.map((id) => [id, "1"])),
  );
  const [items, setItems] = useState<Item[]>(
    init?.type === "itemized"
      ? init.items.map((it, i) => ({ key: i, name: it.name, price: toRupeesString(it.amount), personIds: it.personIds }))
      : [{ key: 0, name: "", price: "", personIds: allIds }],
  );

  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const num = (s: string | undefined) => {
    const n = Number((s ?? "").replace(/,/g, ""));
    return Number.isFinite(n) ? n : NaN;
  };

  const itemsTotal = items.reduce((a, it) => a + (toPaise(it.price) ?? 0), 0);
  const totalPaise = type === "itemized" ? itemsTotal : toPaise(amount) ?? 0;

  // Build the split from the current inputs (paise everywhere).
  const split: SplitInput = useMemo(() => {
    switch (type) {
      case "equal":
        return { type, personIds: equalIds };
      case "exact":
        return {
          type,
          entries: allIds
            .filter((id) => exact[id]?.trim())
            .map((id) => ({ personId: id, amount: toPaise(exact[id]) ?? -1 })),
        };
      case "percent":
        return {
          type,
          entries: allIds
            .filter((id) => percent[id]?.trim() && num(percent[id]) !== 0)
            .map((id) => ({ personId: id, percent: num(percent[id]) })),
        };
      case "shares":
        return {
          type,
          entries: allIds
            .filter((id) => shares[id]?.trim() && num(shares[id]) !== 0)
            .map((id) => ({ personId: id, shares: num(shares[id]) })),
        };
      case "itemized":
        return {
          type,
          items: items.map((it) => ({ name: it.name.trim(), amount: toPaise(it.price) ?? 0, personIds: it.personIds })),
        };
    }
  }, [type, equalIds, exact, percent, shares, items, allIds]);

  // Live preview of who owes what, or the reason it doesn't add up yet.
  const preview = useMemo(() => {
    if (totalPaise <= 0) return { error: "Enter an amount" as string, shares: [] as { personId: number; amount: number }[] };
    try {
      return { error: undefined, shares: computeShares(totalPaise, split, payerId) };
    } catch (e) {
      return { error: e instanceof SplitError ? e.message : "Something's off", shares: [] };
    }
  }, [totalPaise, split, payerId]);

  const shareOf = (id: number) => preview.shares.find((s) => s.personId === id)?.amount ?? 0;

  // Running "left to assign" for exact / percent.
  const exactLeft = totalPaise - allIds.reduce((a, id) => a + (toPaise(exact[id] ?? "") ?? 0), 0);
  const percentLeft = 100 - allIds.reduce((a, id) => a + (num(percent[id]) || 0), 0);

  const submit = () => {
    setError(undefined);
    if (!description.trim()) return setError("What was this for?");
    if (preview.error) return setError(preview.error);
    start(async () => {
      const res = await saveExpense({
        id: initial?.id,
        groupId,
        description,
        amount: totalPaise,
        payerId,
        split,
        date,
      });
      if (res?.error) setError(res.error);
    });
  };

  const rowInput = (
    id: number,
    value: string | undefined,
    set: (v: string) => void,
    suffix: string,
    prefix: string | undefined,
    ariaLabel: string,
  ) => (
    <label className="flex w-32 items-center gap-1 rounded-xl border border-line bg-ink/60 px-3 py-2 focus-within:border-brand/70">
      {prefix && <span className="text-muted">{prefix}</span>}
      <input
        inputMode="decimal"
        className="w-full bg-transparent text-right font-semibold outline-none"
        placeholder="0"
        value={value ?? ""}
        onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ""))}
        aria-label={ariaLabel}
      />
      {suffix && <span className="text-muted">{suffix}</span>}
    </label>
  );

  return (
    <div className="px-5 pb-40">
      {/* Amount */}
      <div className="mt-2 flex animate-rise flex-col items-center">
        <input
          className="w-full bg-transparent text-center text-lg text-text outline-none placeholder:text-muted/60"
          placeholder="What was it for?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          autoFocus={!initial}
          maxLength={80}
        />
        <div className="mt-3 flex items-baseline justify-center">
          <span className="mr-1 text-3xl font-semibold text-muted">₹</span>
          {type === "itemized" ? (
            <span className="text-[56px] font-bold leading-none tracking-tight">
              {toRupeesString(itemsTotal)}
            </span>
          ) : (
            <input
              inputMode="decimal"
              className="bg-transparent text-left text-[56px] font-bold leading-none tracking-tight outline-none placeholder:text-line"
              style={{ width: `${Math.min(Math.max(amount.length, 1), 9) + 0.3}ch` }}
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
              aria-label="Amount"
            />
          )}
        </div>
        {type === "itemized" && <p className="mt-1 text-xs text-muted">Total is the sum of the items</p>}
      </div>

      {/* Date */}
      <div className="mt-6 flex justify-center">
        <input
          type="date"
          className="rounded-full border border-line bg-card-2 px-4 py-2 text-sm text-text outline-none"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Date"
        />
      </div>

      {/* Paid by */}
      <p className="label mt-8">Paid by</p>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setPayerId(m.id)}
            className={`chip py-1.5 pl-1.5 ${payerId === m.id ? "chip-on" : "chip-off"}`}
          >
            <Avatar id={m.id} name={m.name} size={26} />
            {label(m)}
          </button>
        ))}
      </div>

      {/* Split type */}
      <p className="label mt-8">Split</p>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {TABS.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => setType(t.type)}
            className={`chip ${type === t.type ? "border-transparent bg-gradient-to-r from-brand to-brand-2 text-white" : "chip-off"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{TABS.find((t) => t.type === type)!.hint}</p>

      {/* Per-person rows */}
      {type !== "itemized" && (
        <div className="card mt-4 divide-y divide-line overflow-hidden" key={type}>
          {members.map((m) => {
            const on = type === "equal" ? equalIds.includes(m.id) : shareOf(m.id) > 0;
            return (
              <div key={m.id} className="flex animate-rise items-center gap-3 px-4 py-3">
                <Avatar id={m.id} name={m.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{label(m)}</p>
                  <p className={`text-xs ${on ? "text-text/70" : "text-muted"}`}>
                    {on ? formatINR(shareOf(m.id)) : "not included"}
                  </p>
                </div>
                {type === "equal" && (
                  <button
                    type="button"
                    onClick={() =>
                      setEqualIds(on ? equalIds.filter((x) => x !== m.id) : [...equalIds, m.id])
                    }
                    className={`press flex h-7 w-7 items-center justify-center rounded-lg border ${
                      on ? "border-brand bg-brand text-white" : "border-line"
                    }`}
                    aria-label={on ? `Remove ${label(m)}` : `Include ${label(m)}`}
                  >
                    {on && <Icon name="check" className="h-4 w-4" />}
                  </button>
                )}
                {type === "exact" &&
                  rowInput(m.id, exact[m.id], (v) => setExact({ ...exact, [m.id]: v }), "", "₹", `Amount for ${label(m)}`)}
                {type === "percent" &&
                  rowInput(m.id, percent[m.id], (v) => setPercent({ ...percent, [m.id]: v }), "%", undefined, `Percent for ${label(m)}`)}
                {type === "shares" &&
                  rowInput(m.id, shares[m.id], (v) => setShares({ ...shares, [m.id]: v }), "×", undefined, `Shares for ${label(m)}`)}
              </div>
            );
          })}
          {type === "exact" && totalPaise > 0 && (
            <p className={`px-4 py-2.5 text-right text-xs font-semibold ${exactLeft === 0 ? "text-owed" : "text-owe"}`}>
              {exactLeft === 0 ? "All assigned ✓" : exactLeft > 0 ? `${formatINR(exactLeft)} left` : `${formatINR(-exactLeft)} too much`}
            </p>
          )}
          {type === "percent" && (
            <p className={`px-4 py-2.5 text-right text-xs font-semibold ${Math.abs(percentLeft) < 0.001 ? "text-owed" : "text-owe"}`}>
              {Math.abs(percentLeft) < 0.001 ? "100% ✓" : percentLeft > 0 ? `${+percentLeft.toFixed(2)}% left` : `${+(-percentLeft).toFixed(2)}% too much`}
            </p>
          )}
        </div>
      )}

      {/* Itemized */}
      {type === "itemized" && (
        <div className="mt-4 space-y-3">
          {items.map((it, idx) => (
            <div key={it.key} className="card animate-rise p-4">
              <div className="flex items-center gap-2">
                <input
                  className="min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:text-muted/60"
                  placeholder={`Item ${idx + 1} (e.g. Paneer tikka)`}
                  value={it.name}
                  onChange={(e) => setItems(items.map((x) => (x.key === it.key ? { ...x, name: e.target.value } : x)))}
                />
                {rowInput(
                  it.key,
                  it.price,
                  (v) => setItems(items.map((x) => (x.key === it.key ? { ...x, price: v } : x))),
                  "",
                  "₹",
                  `Price of item ${idx + 1}`,
                )}
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setItems(items.filter((x) => x.key !== it.key))}
                    className="press rounded-full p-1.5 text-muted hover:text-brand"
                    aria-label="Remove item"
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const on = it.personIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setItems(
                          items.map((x) =>
                            x.key === it.key
                              ? { ...x, personIds: on ? x.personIds.filter((p) => p !== m.id) : [...x.personIds, m.id] }
                              : x,
                          ),
                        )
                      }
                      className={`chip py-1 pl-1 text-xs ${on ? "chip-on" : "chip-off"}`}
                    >
                      <Avatar id={m.id} name={m.name} size={20} />
                      {label(m)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setItems([...items, { key: Math.max(...items.map((i) => i.key)) + 1, name: "", price: "", personIds: allIds }])
            }
            className="btn-ghost w-full border-dashed"
          >
            <Icon name="plus" className="h-4 w-4" /> Add item
          </button>
          {preview.shares.length > 0 && (
            <div className="card divide-y divide-line overflow-hidden">
              {preview.shares.map((s) => {
                const m = members.find((x) => x.id === s.personId)!;
                return (
                  <div key={s.personId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <Avatar id={m.id} name={m.name} size={26} />
                    <span className="flex-1">{label(m)}</span>
                    <b>{formatINR(s.amount)}</b>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {initial && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm("Delete this expense?")) start(() => deleteExpense(initial.id, groupId));
          }}
          className="mt-8 flex w-full items-center justify-center gap-2 py-3 text-sm font-medium text-brand"
        >
          <Icon name="trash" className="h-4 w-4" /> Delete expense
        </button>
      )}

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[440px] border-t border-line bg-ink/85 px-5 pb-5 pt-3 backdrop-blur-xl">
        {(error || (preview.error && totalPaise > 0)) && (
          <p className="mb-2 text-center text-xs font-medium text-owe">{error ?? preview.error}</p>
        )}
        <button type="button" onClick={submit} disabled={pending} className="btn-brand w-full text-lg">
          {pending ? "Saving…" : initial ? "Save changes" : `Add ${totalPaise > 0 ? formatINR(totalPaise) : "expense"}`}
        </button>
      </div>
    </div>
  );
}
