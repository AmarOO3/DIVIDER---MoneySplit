"use client";

import { useState, useTransition } from "react";
import { joinGroup } from "@/app/actions";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/ui";

export function JoinForm({
  token,
  myName,
  unclaimed,
}: {
  token: string;
  myName: string;
  unclaimed: { id: number; name: string }[];
}) {
  // Pre-select a placeholder whose name matches theirs.
  const first = myName.trim().split(" ")[0].toLowerCase();
  const guess = unclaimed.find((m) => m.name.trim().toLowerCase().split(" ")[0] === first);
  const [choice, setChoice] = useState<number | "new">(guess?.id ?? (unclaimed.length ? -1 : "new"));
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const join = () => {
    setError(undefined);
    start(async () => {
      const res = await joinGroup(token, choice === "new" ? null : choice);
      if (res?.error) setError(res.error);
    });
  };

  const option = (key: number | "new", label: string, hint: string, avatarId: number, avatarName = label) => (
    <button
      key={key}
      type="button"
      onClick={() => setChoice(key)}
      className={`press flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition-colors ${
        choice === key ? "bg-brand/10 ring-brand" : "bg-card ring-line"
      }`}
    >
      <Avatar id={avatarId} name={avatarName} size={38} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      {choice === key && <Icon name="check" className="h-5 w-5 text-brand" />}
    </button>
  );

  return (
    <div className="mt-10">
      {unclaimed.length > 0 && (
        <>
          <p className="label">Which one is you?</p>
          <p className="-mt-1 mb-3 text-sm text-muted">
            Pick your name and every expense already under it becomes yours.
          </p>
          <div className="space-y-2">
            {unclaimed.map((m) => option(m.id, m.name, "That's me", m.id))}
          </div>
        </>
      )}
      <div className={unclaimed.length ? "mt-4" : ""}>
        {option("new", unclaimed.length ? "I'm not on the list" : `Join as ${myName}`, `Join as ${myName}`, 0, myName)}
      </div>

      {error && <p className="mt-4 rounded-2xl bg-brand/10 px-4 py-3 text-sm text-brand">{error}</p>}

      <button type="button" disabled={pending || choice === -1} onClick={join} className="btn-brand mt-6 w-full text-lg">
        {pending ? "Joining…" : choice === -1 ? "Pick your name" : "Join group"}
      </button>
    </div>
  );
}
