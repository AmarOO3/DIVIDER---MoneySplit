import Link from "next/link";
import { redirect } from "next/navigation";
import { getGroup, getGroupByInvite } from "@/lib/queries";
import { getSession, requireUser } from "@/lib/session";
import { AvatarStack, EmptyState } from "@/components/ui";
import { JoinForm } from "./JoinForm";

/** Where an invite link lands: show the group, let them pick "That's me", then join. */
export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  // Signed out: sign in first, then come straight back here.
  if (!(await getSession())) redirect(`/welcome?next=/join/${encodeURIComponent(token)}`);
  const { userId, isGuest, profile } = await requireUser();
  const group = await getGroupByInvite(token);

  if (!group) {
    return (
      <main className="pt-16">
        <EmptyState
          emoji="🔗"
          title="This invite link has expired"
          body="The group admin may have reset it. Ask them for a new link."
          action={<Link href="/" className="btn-brand">Go to Divider</Link>}
        />
      </main>
    );
  }
  if (await getGroup(userId, group.id)) redirect(`/groups/${group.id}`);

  const admin = group.members.find((m) => m.userId === group.createdBy);
  const unclaimed = group.members.filter((m) => m.userId === null).map((m) => ({ id: m.id, name: m.name }));

  return (
    <main className="px-5 pb-10 pt-10">
      <section className="relative flex animate-rise flex-col items-center text-center">
        <div className="pointer-events-none absolute top-0 h-40 w-64 rounded-full bg-brand/25 blur-3xl" />
        <p className="relative text-xs font-semibold uppercase tracking-[0.2em] text-brand">You&apos;re invited</p>
        <span className="relative mt-4 flex h-24 w-24 items-center justify-center rounded-[30px] bg-gradient-to-br from-card-2 to-line text-6xl ring-1 ring-line">
          {group.emoji}
        </span>
        <h1 className="relative mt-4 text-[28px] font-bold leading-tight">{group.name}</h1>
        <p className="relative mt-1 text-sm text-muted">
          {admin ? `${admin.name} invited you to split expenses` : "Split expenses together on Divider"}
        </p>
        <div className="relative mt-3 flex items-center gap-2">
          <AvatarStack people={group.members} size={26} />
          <span className="text-sm text-muted">{group.members.length} people</span>
        </div>
      </section>

      {isGuest ? (
        <div className="mt-10 space-y-3">
          <p className="text-center text-sm text-muted">
            You&apos;re in the demo. Sign in with Google to join this group for real.
          </p>
          <Link href={`/welcome?next=/join/${token}`} className="btn-brand w-full">
            Sign in to join
          </Link>
        </div>
      ) : (
        <JoinForm token={token} myName={profile.name} unclaimed={unclaimed} />
      )}
    </main>
  );
}
