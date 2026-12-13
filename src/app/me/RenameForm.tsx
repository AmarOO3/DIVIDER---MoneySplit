"use client";

import { useState, useTransition } from "react";
import { renameMe } from "@/app/actions";

export function RenameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await renameMe(name);
          setMsg(res?.error ? { ok: false, text: res.error } : { ok: true, text: "Saved" });
        });
      }}
    >
      <label className="label" htmlFor="myname">Your name</label>
      <div className="flex gap-2">
        <input id="myname" className="field" placeholder="e.g. Priya" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-brand shrink-0" disabled={pending}>Save</button>
      </div>
      {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-owed" : "text-owe"}`}>{msg.text}</p>}
    </form>
  );
}
