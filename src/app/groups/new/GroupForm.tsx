"use client";

import { useState, useTransition } from "react";
import { createGroup } from "@/app/actions";
import { PeoplePicker, type PickerValue } from "@/components/PeoplePicker";

const EMOJIS = ["🍕", "🏠", "✈️", "🏖️", "🍻", "🎉", "🛒", "🚗", "🏔️", "🎬", "☕", "💼"];

export function GroupForm({
  friends,
  initialName = "",
  initialEmoji,
}: {
  friends: { id: number; name: string }[];
  initialName?: string;
  initialEmoji?: string;
}) {
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(initialEmoji && EMOJIS.includes(initialEmoji) ? initialEmoji : EMOJIS[0]);
  const [members, setMembers] = useState<PickerValue>({ memberIds: [], newMemberNames: [] });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const count = members.memberIds.length + members.newMemberNames.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    start(async () => {
      const res = await createGroup({ name, emoji, ...members });
      if (res?.error) setError(res.error);
    });
  };

  return (
    <form onSubmit={submit} className="px-5 pb-10">
      <div className="mt-2 flex animate-rise flex-col items-center">
        <span className="flex h-24 w-24 animate-pop items-center justify-center rounded-[28px] bg-gradient-to-br from-brand/25 to-brand-2/10 text-6xl ring-1 ring-brand/30" key={emoji}>
          {emoji}
        </span>
        <div className="no-scrollbar mt-4 flex max-w-full gap-2 overflow-x-auto pb-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setEmoji(e)}
              className={`press flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-2xl ${
                e === emoji ? "bg-brand/20 ring-1 ring-brand" : "bg-card-2"
              }`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>

      <label className="label mt-8" htmlFor="name">Group name</label>
      <input
        id="name"
        className="field text-lg"
        placeholder="Goa trip, Flat 302, Friday lunch…"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        maxLength={60}
      />

      <p className="label mt-8">Who&apos;s in? <span className="normal-case tracking-normal">(you&apos;re added automatically)</span></p>
      <PeoplePicker people={friends} value={members} onChange={setMembers} />

      {error && <p className="mt-6 rounded-2xl bg-brand/10 px-4 py-3 text-sm text-brand">{error}</p>}

      <button type="submit" disabled={pending} className="btn-brand mt-8 w-full text-lg">
        {pending ? "Creating…" : `Create group${count ? ` with ${count + 1} people` : ""}`}
      </button>
    </form>
  );
}
