"use client";

import { useState, useTransition } from "react";
import {
  addMembers,
  deleteGroup,
  deleteSettlement,
  getInviteToken,
  leaveGroup,
  removeMember,
  resetInvite,
  setSimplify,
} from "@/app/actions";
import { formatINR } from "@/lib/money";
import { Icon } from "@/components/Icon";
import { PeoplePicker, type PickerValue } from "@/components/PeoplePicker";
import { Sheet } from "@/components/Sheet";
import { Avatar, AvatarStack } from "@/components/ui";

export type MemberView = {
  id: number;
  name: string;
  imageUrl: string | null;
  isMe: boolean;
  linked: boolean;
  isAdmin: boolean;
  net: number;
};

type GroupInfo = {
  groupId: number;
  groupName: string;
  isAdmin: boolean;
  isGuest: boolean;
  inviteToken: string | null;
  members: MemberView[];
};

export function SimplifyToggle({ groupId, on, canToggle }: { groupId: number; on: boolean; canToggle: boolean }) {
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState(on);
  if (!canToggle) {
    return <span className="text-xs font-medium text-muted">{on ? "Simplified" : "Not simplified"}</span>;
  }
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

/** Invite link block: create, copy, share, and (admin) reset. */
function InviteBlock({ groupId, groupName, isAdmin, isGuest, inviteToken }: Omit<GroupInfo, "members">) {
  const [token, setToken] = useState(inviteToken);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (isGuest) {
    return (
      <a href="/welcome?signin=1" className="card block border-brand/30 bg-brand/5 p-4 text-sm">
        <b className="font-semibold">Sign in with Google to invite friends.</b>{" "}
        <span className="text-muted">Demo groups can&apos;t be shared.</span>
      </a>
    );
  }

  // Only rendered once the sheet is open, so this runs in the browser.
  const link = token ? `${window.location.origin}/join/${token}` : "";

  const create = () =>
    start(async () => {
      const res = await getInviteToken(groupId);
      if (res.error) setError(res.error);
      else setToken(res.token!);
    });

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand/15 text-brand">
          <Icon name="link" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Invite with a link</p>
          <p className="truncate text-xs text-muted">
            {token ? link : "Friends sign in with Google and see this group."}
          </p>
        </div>
      </div>
      {error && <p className="mx-4 mb-3 rounded-xl bg-brand/10 px-3 py-2 text-sm text-brand">{error}</p>}
      {token ? (
        <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
          <button
            type="button"
            className="btn-brand py-2.5 text-sm"
            onClick={async () => {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            <Icon name={copied ? "check" : "link"} className="h-4 w-4" /> {copied ? "Copied" : "Copy link"}
          </button>
          <button
            type="button"
            className="btn-ghost py-2.5 text-sm"
            onClick={async () => {
              const text = `Join "${groupName}" on Divider so we can split expenses:`;
              if (navigator.share) {
                await navigator.share({ title: groupName, text, url: link }).catch(() => {});
              } else {
                window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`, "_blank");
              }
            }}
          >
            <Icon name="share" className="h-4 w-4" /> Share
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={pending}
              className="col-span-2 py-1 text-xs font-semibold text-muted hover:text-brand"
              onClick={() => {
                if (!confirm("Make a new link? The old one will stop working.")) return;
                start(async () => {
                  const res = await resetInvite(groupId);
                  if (res.error) setError(res.error);
                  else setToken(res.token!);
                });
              }}
            >
              {pending ? "Resetting…" : "Reset link"}
            </button>
          )}
        </div>
      ) : (
        <div className="border-t border-line p-3">
          <button type="button" disabled={pending} className="btn-brand w-full py-2.5 text-sm" onClick={create}>
            {pending ? "Creating…" : "Create invite link"}
          </button>
        </div>
      )}
    </div>
  );
}

function MemberRow({ m, groupId, canRemove }: { m: MemberView; groupId: number; canRemove: boolean }) {
  const [pending, start] = useTransition();
  const status = m.isAdmin ? "Admin" : m.linked ? "Joined" : "Hasn't joined yet";
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Avatar id={m.id} name={m.name} imageUrl={m.imageUrl} size={38} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{m.isMe ? `${m.name} (you)` : m.name}</p>
        <p className={`flex items-center gap-1 text-xs ${m.linked ? "text-owed" : "text-muted"}`}>
          {m.isAdmin && <Icon name="crown" className="h-3 w-3" />}
          {status}
        </p>
      </div>
      {m.net !== 0 ? (
        <span className={`text-sm font-semibold ${m.net > 0 ? "text-owed" : "text-owe"}`}>
          {m.net > 0 ? "gets " : "owes "}
          {formatINR(Math.abs(m.net))}
        </span>
      ) : (
        <span className="text-xs text-muted">settled</span>
      )}
      {canRemove && !m.isMe && m.net === 0 && (
        <button
          type="button"
          disabled={pending}
          aria-label={`Remove ${m.name}`}
          className="press -mr-1 rounded-full p-1.5 text-muted hover:bg-card-2 hover:text-brand"
          onClick={() => {
            if (!confirm(`Remove ${m.name} from the group?`)) return;
            start(async () => {
              const res = await removeMember(groupId, m.id);
              if (res?.error) alert(res.error);
            });
          }}
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function MembersSheet({ open, onClose, info }: { open: boolean; onClose: () => void; info: GroupInfo }) {
  return (
    <Sheet open={open} onClose={onClose} title="People">
      <InviteBlock {...info} />
      <div className="card mt-4 divide-y divide-line overflow-hidden">
        {info.members.map((m) => (
          <MemberRow key={m.id} m={m} groupId={info.groupId} canRemove={info.isAdmin} />
        ))}
      </div>
      {info.isAdmin && (
        <p className="mt-3 text-center text-xs text-muted">You can remove people once they&apos;re settled up.</p>
      )}
    </Sheet>
  );
}

/** "4 people · Invite" under the group header. */
export function MembersButton({ info }: { info: GroupInfo }) {
  const [open, setOpen] = useState(false);
  const waiting = info.members.filter((m) => !m.linked).length;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="press relative mt-2 flex items-center gap-2">
        <AvatarStack people={info.members} size={26} />
        <span className="text-sm text-muted">
          {info.members.length} people{waiting ? ` · ${waiting} not joined` : ""}
        </span>
        <span className="rounded-full bg-brand/15 px-2.5 py-1 text-xs font-semibold text-brand">Invite</span>
      </button>
      <MembersSheet open={open} onClose={() => setOpen(false)} info={info} />
    </>
  );
}

export function GroupMenu({ info, friends }: { info: GroupInfo; friends: { id: number; name: string }[] }) {
  const { groupId, groupName, isAdmin } = info;
  const [open, setOpen] = useState<"menu" | "add" | "people" | null>(null);
  const [members, setMembers] = useState<PickerValue>({ memberIds: [], newMemberNames: [] });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const count = members.memberIds.length + members.newMemberNames.length;
  const myNet = info.members.find((m) => m.isMe)?.net ?? 0;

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
          <button type="button" className="btn-ghost w-full justify-start" onClick={() => setOpen("people")}>
            <Icon name="link" /> Invite &amp; members
          </button>
          <button type="button" className="btn-ghost w-full justify-start" onClick={() => setOpen("add")}>
            <Icon name="groups" /> Add people by name
          </button>
          {isAdmin ? (
            <button
              type="button"
              className="btn-ghost w-full justify-start text-brand"
              disabled={pending}
              onClick={() => {
                if (confirm(`Delete "${groupName}" and all its expenses for everyone? This can't be undone.`)) {
                  start(() => deleteGroup(groupId));
                }
              }}
            >
              <Icon name="trash" /> Delete group
            </button>
          ) : (
            <button
              type="button"
              className="btn-ghost w-full justify-start text-brand disabled:opacity-60"
              disabled={pending || myNet !== 0}
              onClick={() => {
                if (!confirm(`Leave "${groupName}"? You can rejoin with the invite link.`)) return;
                setError(undefined);
                start(async () => {
                  const res = await leaveGroup(groupId);
                  if (res?.error) setError(res.error);
                });
              }}
            >
              <Icon name="leave" /> Leave group
              {myNet !== 0 && <span className="ml-auto text-xs font-normal text-muted">settle up first</span>}
            </button>
          )}
          {error && <p className="rounded-xl bg-brand/10 px-3 py-2 text-sm text-brand">{error}</p>}
        </div>
      </Sheet>

      <MembersSheet open={open === "people"} onClose={() => setOpen(null)} info={info} />

      <Sheet open={open === "add"} onClose={() => setOpen(null)} title="Add people">
        <p className="mb-4 text-sm text-muted">
          Add friends by name now. They can claim their name later from the invite link.
        </p>
        <PeoplePicker people={friends} value={members} onChange={setMembers} />
        {error && <p className="mt-4 rounded-xl bg-brand/10 px-3 py-2 text-sm text-brand">{error}</p>}
        <button
          type="button"
          disabled={pending || count === 0}
          className="btn-brand mt-6 w-full"
          onClick={() =>
            start(async () => {
              const res = await addMembers({ groupId, ...members });
              if (res?.error) return setError(res.error);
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
