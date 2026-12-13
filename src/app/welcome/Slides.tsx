"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { startDemo } from "@/app/actions";
import { authClient } from "@/lib/auth-client";
import { SEEN_INTRO_COOKIE } from "@/lib/intro";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/ui";

export type WelcomeMode = "signedOut" | "guest" | "signedIn";

const SLIDES = [
  {
    kicker: "Welcome to Divider",
    title: "Split bills,\nnot friendships.",
    body: "Track shared expenses with friends and flatmates. No ads. No daily limits. Ever.",
  },
  {
    kicker: "Groups",
    title: "A group for\neverything.",
    body: "Trips, flats, office lunches. Add people by name and every rupee stays in its group.",
  },
  {
    kicker: "Smart splits",
    title: "Split it\nyour way.",
    body: "Equally, exact amounts, percentages, shares, or item by item off the bill.",
  },
  {
    kicker: "Settle up",
    title: "Fewer payments.\nZero awkwardness.",
    body: "Divider simplifies who owes whom, so the group settles in as few payments as possible.",
  },
];
const LAST = SLIDES.length - 1;

export function Slides({
  startAt,
  mode,
  googleEnabled,
  next,
  invite,
}: {
  startAt: number;
  mode: WelcomeMode;
  googleEnabled: boolean;
  /** Where to go after Google sign-in (an invite link). */
  next?: string;
  /** Set when they arrived from an invite link. */
  invite?: { name: string; emoji: string } | null;
}) {
  const router = useRouter();
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(startAt);
  const [busy, setBusy] = useState<"google" | "demo" | null>(null);
  const [error, setError] = useState<string>();

  // Jump straight to the starting slide (e.g. returning visitors land on sign-in).
  useEffect(() => {
    const el = track.current;
    if (el && startAt > 0) el.scrollTo({ left: startAt * el.clientWidth, behavior: "instant" });
  }, [startAt]);

  // Remember that this device has seen the intro once it reaches the last slide.
  useEffect(() => {
    if (index === LAST) {
      document.cookie = `${SEEN_INTRO_COOKIE}=1; max-age=31536000; path=/; samesite=lax`;
    }
  }, [index]);

  const goTo = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  const signInWithGoogle = async () => {
    setError(undefined);
    setBusy("google");
    const res = await authClient.signIn.social({ provider: "google", callbackURL: next ?? "/" });
    if (res.error) {
      setBusy(null);
      setError(res.error.message ?? "Couldn't start Google sign-in");
    }
  };

  const tryDemo = async () => {
    setError(undefined);
    setBusy("demo");
    const res = await authClient.signIn.anonymous();
    if (res.error) {
      setBusy(null);
      setError(res.error.message ?? "Couldn't start the demo");
      return;
    }
    await startDemo(); // seeds the demo groups, then redirects home
  };

  return (
    <main className="fixed inset-0 z-50 mx-auto flex w-full max-w-[440px] flex-col overflow-hidden bg-ink">
      {/* Ambient glow that shifts colour per slide */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 animate-glow rounded-full blur-3xl transition-colors duration-700"
        style={{ background: ["#ff3b5c55", "#7c5cff55", "#ff7a4555", "#2ad39b44"][index] }}
      />

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-6">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.25em] text-brand">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" /> Divider
        </p>
        {index < LAST && (
          <button type="button" onClick={() => goTo(LAST)} className="press text-sm font-medium text-muted">
            Skip
          </button>
        )}
      </div>

      {/* Slides */}
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="no-scrollbar relative z-10 flex flex-1 snap-x snap-mandatory overflow-x-auto"
      >
        {SLIDES.map((s, i) => (
          <section key={i} className="flex w-full shrink-0 snap-center flex-col px-6" aria-hidden={i !== index}>
            <div className="flex flex-1 items-center justify-center">
              <Illustration slide={i} active={i === index} />
            </div>
            <div className={i === index ? "animate-rise" : "opacity-0"}>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">{s.kicker}</p>
              <h1 className="mt-2 whitespace-pre-line text-[34px] font-bold leading-[1.1] tracking-tight">{s.title}</h1>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">{s.body}</p>
            </div>
          </section>
        ))}
      </div>

      {/* Bottom: dots + actions */}
      <div className="relative z-10 px-6 pb-8 pt-6">
        <div className="mb-6 flex gap-2">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === index ? "w-8 bg-gradient-to-r from-brand to-brand-2" : "w-1.5 bg-line"
              }`}
            />
          ))}
        </div>

        {index < LAST ? (
          <button type="button" onClick={() => goTo(index + 1)} className="btn-brand w-full text-lg">
            Next <Icon name="chevron" className="h-5 w-5" />
          </button>
        ) : mode === "signedIn" ? (
          <button type="button" onClick={() => router.replace("/")} className="btn-brand w-full text-lg">
            Back to Divider
          </button>
        ) : (
          <div className="animate-rise space-y-3">
            {invite && (
              <div className="card flex items-center gap-3 border-brand/30 bg-brand/5 p-3">
                <span className="text-3xl">{invite.emoji}</span>
                <p className="text-sm">
                  You&apos;re invited to <b className="font-semibold">{invite.name}</b>.{" "}
                  <span className="text-muted">Sign in to join.</span>
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={!googleEnabled || busy !== null}
              className="press flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-5 py-3.5 text-lg font-semibold text-[#1f1f1f] disabled:opacity-50"
            >
              <GoogleMark />
              {busy === "google" ? "Opening Google…" : "Continue with Google"}
            </button>
            {mode === "signedOut" && !invite && (
              <button type="button" onClick={tryDemo} disabled={busy !== null} className="btn-ghost w-full py-3.5 text-lg">
                {busy === "demo" ? "Setting up your demo…" : "Try the demo, no sign-up"}
              </button>
            )}
            {!googleEnabled && (
              <p className="text-center text-xs text-owe">
                Google sign-in isn&apos;t set up yet: add your OAuth keys to .env.local.
              </p>
            )}
            {error && <p className="text-center text-xs text-owe">{error}</p>}
          </div>
        )}
      </div>
    </main>
  );
}

// ------------------------------------------------------------ illustrations

function Illustration({ slide, active }: { slide: number; active: boolean }) {
  if (!active) return <div className="h-72" />;
  switch (slide) {
    case 0:
      return <ReceiptsArt />;
    case 1:
      return <GroupsArt />;
    case 2:
      return <SplitArt />;
    default:
      return <SettleArt />;
  }
}

function ReceiptsArt() {
  const cards = [
    { label: "Dinner", amt: "₹2,400", emoji: "🍽️", rot: "-rotate-6", pos: "left-0 top-6", delay: 0 },
    { label: "Airport cab", amt: "₹640", emoji: "🚕", rot: "rotate-3", pos: "right-0 top-24", delay: 120 },
    { label: "Movie night", amt: "₹900", emoji: "🎬", rot: "-rotate-2", pos: "left-6 top-44", delay: 240 },
  ];
  return (
    <div className="relative h-72 w-full max-w-[320px]">
      {cards.map((c, i) => (
        <div
          key={c.label}
          className={`absolute ${c.pos} ${c.rot} w-60 animate-pop`}
          style={{ animationDelay: `${c.delay}ms` }}
        >
          <div className="card flex animate-float items-center gap-3 p-3.5 shadow-2xl" style={{ animationDelay: `${i * 0.8}s` }}>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-card-2 text-2xl">{c.emoji}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{c.label}</p>
              <p className="text-xs text-owed">split 3 ways</p>
            </div>
            <p className="text-sm font-bold">{c.amt}</p>
          </div>
        </div>
      ))}
      <div className="absolute bottom-0 right-4 animate-pop rounded-full bg-gradient-to-r from-brand to-brand-2 px-4 py-2 text-sm font-bold text-white shadow-lg [animation-delay:400ms]">
        0 ads · ∞ expenses
      </div>
    </div>
  );
}

function GroupsArt() {
  const groups = [
    { emoji: "🏖️", name: "Goa Trip", people: [1, 2, 3] },
    { emoji: "🏠", name: "Flat 302", people: [4, 5, 1] },
    { emoji: "🍕", name: "Friday Lunch", people: [2, 6, 1] },
    { emoji: "🎉", name: "Birthday", people: [3, 7, 5, 1] },
  ];
  return (
    <div className="grid w-full max-w-[320px] grid-cols-2 gap-3">
      {groups.map((g, i) => (
        <div
          key={g.name}
          className="card animate-pop p-4"
          style={{ animationDelay: `${i * 110}ms` }}
        >
          <span className="block animate-float text-4xl" style={{ animationDelay: `${i * 0.6}s` }}>
            {g.emoji}
          </span>
          <p className="mt-3 truncate font-semibold">{g.name}</p>
          <div className="mt-2 flex -space-x-2">
            {g.people.map((p) => (
              <Avatar key={p} id={p} name={"ABCDEFGH"[p]} size={22} ring />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const SPLIT_MODES = [
  { label: "Equally", amounts: ["₹400", "₹400", "₹400"] },
  { label: "Exact ₹", amounts: ["₹500", "₹300", "₹400"] },
  { label: "Percent", amounts: ["50%", "25%", "25%"] },
  { label: "Shares", amounts: ["2×", "1×", "1×"] },
  { label: "Items", amounts: ["🍕 ₹520", "🥗 ₹380", "🍹 ₹300"] },
];

function SplitArt() {
  const [mode, setMode] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMode((m) => (m + 1) % SPLIT_MODES.length), 1500);
    return () => clearInterval(t);
  }, []);
  const people = ["You", "Rahul", "Priya"];
  return (
    <div className="card w-full max-w-[320px] animate-pop p-5">
      <div className="flex items-center justify-between">
        <p className="font-semibold">Team dinner</p>
        <p className="text-xl font-bold">₹1,200</p>
      </div>
      <div className="no-scrollbar mt-4 flex gap-1.5 overflow-hidden">
        {SPLIT_MODES.map((m, i) => (
          <span
            key={m.label}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-300 ${
              i === mode ? "bg-gradient-to-r from-brand to-brand-2 text-white" : "bg-card-2 text-muted"
            }`}
          >
            {m.label}
          </span>
        ))}
      </div>
      <div className="mt-4 space-y-2.5">
        {people.map((p, i) => (
          <div key={p} className="flex items-center gap-3">
            <Avatar id={i + 1} name={p} size={32} />
            <span className="flex-1 text-sm font-medium">{p}</span>
            <span key={`${mode}-${i}`} className="animate-pop text-sm font-bold" style={{ animationDelay: `${i * 70}ms` }}>
              {SPLIT_MODES[mode].amounts[i]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SettleArt() {
  const [simplified, setSimplified] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setSimplified((s) => !s), 2200);
    return () => clearInterval(t);
  }, []);
  const before = [
    ["Rahul", "Priya", "₹300"],
    ["Priya", "You", "₹500"],
    ["Rahul", "You", "₹200"],
  ];
  const after = [
    ["Rahul", "You", "₹500"],
    ["Priya", "You", "₹200"],
  ];
  const rows = simplified ? after : before;
  return (
    <div className="card w-full max-w-[320px] animate-pop p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{simplified ? "Simplified" : "Who owes whom"}</p>
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
            simplified ? "bg-owed/15 text-owed" : "bg-card-2 text-muted"
          }`}
        >
          {simplified ? "2 payments" : "3 payments"}
        </span>
      </div>
      <div className="mt-4 space-y-2.5" key={String(simplified)}>
        {rows.map(([from, to, amt], i) => (
          <div
            key={`${from}-${to}`}
            className="flex animate-rise items-center gap-2 rounded-2xl bg-card-2 px-3 py-2.5"
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <Avatar id={from === "Rahul" ? 2 : 3} name={from} size={28} />
            <Icon name="chevron" className="h-4 w-4 text-muted" />
            <Avatar id={to === "You" ? 1 : 3} name={to} size={28} />
            <span className="flex-1 truncate text-sm">
              {from} → {to}
            </span>
            <b className={`text-sm ${to === "You" ? "text-owed" : ""}`}>{amt}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
