"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { Avatar } from "./ui";

export type PickerValue = { memberIds: number[]; newMemberNames: string[] };

/** Pick existing people as chips, or type new names to add them. */
export function PeoplePicker({
  people,
  value,
  onChange,
}: {
  people: { id: number; name: string }[];
  value: PickerValue;
  onChange: (v: PickerValue) => void;
}) {
  const [draft, setDraft] = useState("");

  const toggle = (id: number) =>
    onChange({
      ...value,
      memberIds: value.memberIds.includes(id)
        ? value.memberIds.filter((x) => x !== id)
        : [...value.memberIds, id],
    });

  const addDraft = () => {
    const name = draft.trim();
    if (!name) return;
    const existing = people.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!value.memberIds.includes(existing.id)) toggle(existing.id);
    } else if (!value.newMemberNames.some((n) => n.toLowerCase() === name.toLowerCase())) {
      onChange({ ...value, newMemberNames: [...value.newMemberNames, name] });
    }
    setDraft("");
  };

  return (
    <div>
      <div className="flex gap-2">
        <input
          className="field"
          placeholder="Type a name and press Enter"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addDraft();
            }
          }}
        />
        <button type="button" onClick={addDraft} className="btn-ghost shrink-0 px-4" aria-label="Add person">
          <Icon name="plus" />
        </button>
      </div>

      {(people.length > 0 || value.newMemberNames.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {people.map((p) => {
            const on = value.memberIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggle(p.id)}
                className={`chip py-1.5 pl-1.5 ${on ? "chip-on" : "chip-off"}`}
              >
                <Avatar id={p.id} name={p.name} size={24} />
                {p.name}
                {on && <Icon name="check" className="h-4 w-4 text-brand" />}
              </button>
            );
          })}
          {value.newMemberNames.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() =>
                onChange({ ...value, newMemberNames: value.newMemberNames.filter((x) => x !== n) })
              }
              className="chip chip-on animate-pop py-1.5"
            >
              <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold uppercase text-white">new</span>
              {n}
              <Icon name="close" className="h-3.5 w-3.5 text-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
