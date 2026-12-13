import { listPeople } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { TopBar } from "@/components/ui";
import { GroupForm } from "./GroupForm";

export default async function NewGroupPage({ searchParams }: PageProps<"/groups/new">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 60) : undefined);
  const friends = listPeople(userId)
    .filter((p) => !p.isMe)
    .map((p) => ({ id: p.id, name: p.name }));
  return (
    <main>
      <TopBar back="/groups" title="New group" />
      <GroupForm friends={friends} initialName={str(sp.name)} initialEmoji={str(sp.emoji)} />
    </main>
  );
}
