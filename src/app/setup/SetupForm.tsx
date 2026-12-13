"use client";

import { useState, useTransition } from "react";
import { completeSetup } from "@/app/actions";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/ui";

const IDEAS = [
  { emoji: "🏖️", label: "Trip", name: "Weekend Trip" },
  { emoji: "🏠", label: "Flat", name: "Our Flat" },
  { emoji: "🍕", label: "Lunch", name: "Office Lunch" },
  { emoji: "🎉", label: "Party", name: "Party" },
];

export function SetupForm({ id, name: initialName, imageUrl }: { id: number; name: string; imageUrl: string | null }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const finish = (next: string) => {
    setError(undefined);
    start(async () => {
      const res = await completeSetup({ name, next });
      if (res?.error) setError(res.error);
    });
  };

  return (
    <main className="px-6 pb-10 pt-10">
      <div className="pointer-events-none absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 animate-glow rounded-full bg-brand/25 blur-3xl" />

      <section className="relative flex animate-rise flex-col items-center text-center">
        <div className="rounded-full bg-gradient-to-br from-brand to-brand-2 p-1">
          <Avatar id={id} name={name || "Me"} imageUrl={imageUrl} size={92} />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-brand">You&apos;re in</p>
        <h1 className="mt-1 text-[30px] font-bold leading-tight">Welcome to Divider{name ? `, ${name.split(" ")[0]}` : ""}!</h1>
        <p className="mt-2 text-sm text-muted">Two quick things and you&apos;re ready to split.</p>
      </section>

      <label className="label relative mt-10" htmlFor="setup-name">
        1 · What should friends see you as?
      </label>
      <input
        id="setup-name"
        className="field relative text-lg"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        maxLength={40}
      />

      <p className="label relative mt-8">2 · Start your first group</p>
      <div className="relative grid grid-cols-2 gap-3">
        {IDEAS.map((idea, i) => (
          <button
            key={idea.label}
            type="button"
            disabled={pending}
            onClick={() =>
              finish(`/groups/new?${new URLSearchParams({ name: idea.name, emoji: idea.emoji })}`)
            }
            className="card press flex animate-rise flex-col items-start p-4 text-left disabled:opacity-60"
            style={{ animationDelay: `${120 + i * 60}ms` }}
          >
            <span className="text-3xl">{idea.emoji}</span>
            <span className="mt-2 font-semibold">{idea.label}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() => finish("/groups/new")}
        className="btn-brand relative mt-4 w-full"
      >
        <Icon name="plus" /> Custom group
      </button>

      {error && <p className="relative mt-4 text-center text-sm text-owe">{error}</p>}

      <button
        type="button"
        disabled={pending}
        onClick={() => finish("/")}
        className="relative mt-4 w-full py-3 text-sm font-medium text-muted"
      >
        {pending ? "One sec…" : "Skip for now"}
      </button>
    </main>
  );
}
