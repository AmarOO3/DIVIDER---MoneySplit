import { listPeople } from "@/lib/queries";
import { TopBar } from "@/components/ui";
import { GroupForm } from "./GroupForm";

export default function NewGroupPage() {
  const friends = listPeople()
    .filter((p) => !p.isMe)
    .map((p) => ({ id: p.id, name: p.name }));
  return (
    <main>
      <TopBar back="/groups" title="New group" />
      <GroupForm friends={friends} />
    </main>
  );
}
