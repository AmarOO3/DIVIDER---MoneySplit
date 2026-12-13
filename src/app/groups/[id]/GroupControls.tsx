"use client";

import { useState, useTransition } from "react";
import { addMembers, deleteGroup, deleteSettlement, setSimplify } from "@/app/actions";
import { Icon } from "@/components/Icon";
import { PeoplePicker, type PickerValue } from "@/components/PeoplePicker";
import { Sheet } from "@/components/Sheet";

export function SimplifyToggle({ groupId, on }: { groupId: number; on: boolean }) {
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState(on);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        setOptimistic(!optimistic);
        start(() => setSimplify(groupId, !optimistic));
      }}
      className="flex items-center gap-2 text-xs font-medium text-muted"
      title="Simplify debts: fewer payments to settle the group"
    >
      Simplify
      <span
        className={`relative h-5 w-9 rounded-full transition-colors ${optimistic ? "bg-brand" : "bg-line"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            optimistic ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export function DeleteSettlementButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this payment?")) start(() => deleteSettlement(id));
      }}
      className="press -mr-1 rounded-full p-1.5 text-muted hover:bg-card-2 hover:text-brand"
      aria-label="Delete payment"
    >
      <Icon name="trash" className="h-4 w-4" />
    </button>
  );
}

export function GroupMenu({
  groupId,
  groupName,
  friends,
}: {
  groupId: number;
  groupName: string;
  friends: { id: number; name: string }[];
}) {
  const [open, setOpen] = useState<"menu" | "add" | null>(null);
  const [members, setMembers] = useState<PickerValue>({ memberIds: [], newMemberNames: [] });
  const [pending, start] = useTransition();
  const count = members.memberIds.length + members.newMemberNames.length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen("menu")}
        className="press rounded-full p-2 hover:bg-card-2"
        aria-label="Group options"
      >
        <Icon name="more" className="h-6 w-6" />
      </button>

      <Sheet open={open === "menu"} onClose={() => setOpen(null)} title={groupName}>
        <div className="space-y-2">
          <button type="button" className="btn-ghost w-full justify-start" onClick={() => setOpen("add")}>
            <Icon name="groups" /> Add people
          </button>
          <button
            type="button"
            className="btn-ghost w-full justify-start text-brand"
            disabled={pending}
            onClick={() => {
              if (confirm(`Delete "${groupName}" and all its expenses? This can't be undone.`)) {
                start(() => deleteGroup(groupId));
              }
            }}
          >
            <Icon name="trash" /> Delete group
          </button>
        </div>
      </Sheet>

      <Sheet open={open === "add"} onClose={() => setOpen(null)} title="Add people">
        <PeoplePicker people={friends} value={members} onChange={setMembers} />
        <button
          type="button"
          disabled={pending || count === 0}
          className="btn-brand mt-6 w-full"
          onClick={() =>
            start(async () => {
              await addMembers({ groupId, ...members });
              setMembers({ memberIds: [], newMemberNames: [] });
              setOpen(null);
            })
          }
        >
          {pending ? "Adding…" : count ? `Add ${count} ${count === 1 ? "person" : "people"}` : "Pick people to add"}
        </button>
      </Sheet>
    </>
  );
}
