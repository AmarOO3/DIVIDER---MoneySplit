import Image from "next/image";
import Link from "next/link";
import { formatINR } from "@/lib/money";
import { Icon } from "./Icon";

const GRADIENTS = [
  "from-[#ff3b5c] to-[#ff7a45]",
  "from-[#7c5cff] to-[#c86bff]",
  "from-[#00b4d8] to-[#2ad39b]",
  "from-[#ffab4c] to-[#ff5e62]",
  "from-[#3a86ff] to-[#5ee7df]",
  "from-[#f72585] to-[#b5179e]",
  "from-[#06d6a0] to-[#118ab2]",
  "from-[#ffd166] to-[#ef476f]",
];

export function Avatar({
  id,
  name,
  size = 40,
  ring = false,
  imageUrl,
}: {
  id: number;
  name: string;
  size?: number;
  ring?: boolean;
  /** Profile photo (e.g. from Google); falls back to initials. */
  imageUrl?: string | null;
}) {
  if (imageUrl) {
    return (
      <Image
        src={imageUrl}
        alt={name}
        width={size}
        height={size}
        className={`shrink-0 rounded-full object-cover ${ring ? "ring-2 ring-ink" : ""}`}
        style={{ width: size, height: size }}
        referrerPolicy="no-referrer"
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ${
        GRADIENTS[id % GRADIENTS.length]
      } ${ring ? "ring-2 ring-ink" : ""}`}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials || "?"}
    </span>
  );
}

export function AvatarStack({
  people,
  size = 28,
}: {
  people: { id: number; name: string; imageUrl?: string | null }[];
  size?: number;
}) {
  const shown = people.slice(0, 4);
  return (
    <span className="flex -space-x-2">
      {shown.map((p) => (
        <Avatar key={p.id} id={p.id} name={p.name} imageUrl={p.imageUrl} size={size} ring />
      ))}
      {people.length > shown.length && (
        <span
          className="inline-flex items-center justify-center rounded-full bg-card-2 text-[10px] font-semibold text-muted ring-2 ring-ink"
          style={{ width: size, height: size }}
        >
          +{people.length - shown.length}
        </span>
      )}
    </span>
  );
}

/** "you are owed ₹X" / "you owe ₹X" / "settled up" from your point of view. */
export function NetLabel({ net, className = "" }: { net: number; className?: string }) {
  if (net === 0) return <span className={`text-muted ${className}`}>settled up</span>;
  return net > 0 ? (
    <span className={`text-owed ${className}`}>
      you are owed <b className="font-semibold">{formatINR(net)}</b>
    </span>
  ) : (
    <span className={`text-owe ${className}`}>
      you owe <b className="font-semibold">{formatINR(-net)}</b>
    </span>
  );
}

export function TopBar({
  title,
  back,
  right,
}: {
  title?: React.ReactNode;
  back?: string;
  right?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 bg-ink/80 px-4 py-3 backdrop-blur-xl">
      {back && (
        <Link href={back} className="press -ml-1 rounded-full p-2 hover:bg-card-2" aria-label="Back">
          <Icon name="back" className="h-6 w-6" />
        </Link>
      )}
      <h1 className="flex-1 truncate text-lg font-semibold">{title}</h1>
      {right}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-center gap-3 px-5">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.18em] text-muted">{children}</h2>
      <span className="h-px flex-1 bg-gradient-to-r from-line to-transparent" />
      {action}
    </div>
  );
}

export function EmptyState({
  emoji,
  title,
  body,
  action,
}: {
  emoji: string;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card mx-5 flex animate-rise flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 text-5xl">{emoji}</span>
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-1 max-w-[16rem] text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function formatDay(date: string): { day: string; month: string } {
  const d = new Date(`${date}T00:00:00`);
  return {
    day: String(d.getDate()),
    month: d.toLocaleString("en-IN", { month: "short" }).toUpperCase(),
  };
}

export function displayName(p: { name: string; isMe: boolean }) {
  return p.isMe ? "You" : p.name;
}
