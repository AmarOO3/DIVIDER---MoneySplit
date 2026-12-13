import { getMe, getOverview, listGroups, listPeople } from "@/lib/queries";
import { formatINR } from "@/lib/money";
import { Avatar, TopBar } from "@/components/ui";
import { RenameForm } from "./RenameForm";

export default function MePage() {
  const me = getMe();
  const { owedToMe, iOwe } = getOverview();
  const stats = [
    { label: "Groups", value: String(listGroups().length) },
    { label: "Friends", value: String(listPeople().length - 1) },
    { label: "Net", value: formatINR(owedToMe - iOwe) },
  ];

  return (
    <main>
      <TopBar title={<span className="text-2xl font-bold">You</span>} />
      <section className="mt-4 flex animate-rise flex-col items-center px-5">
        <Avatar id={me.id} name={me.name === "You" ? "Me" : me.name} size={96} />
        <p className="mt-3 text-2xl font-bold">{me.name === "You" ? "Set your name" : me.name}</p>
        <div className="mt-6 grid w-full grid-cols-3 gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="card px-3 py-3 text-center">
              <p className="text-lg font-bold">{s.value}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-5 mt-8">
        <RenameForm current={me.name === "You" ? "" : me.name} />
      </div>

      <div className="card mx-5 mt-8 p-5 text-sm text-muted">
        <p className="font-semibold text-text">Divider · v1 (local)</p>
        <p className="mt-1">
          No ads. No daily limits. Your data lives in a SQLite file on this computer
          (<code className="text-text/80">data/divider.db</code>).
        </p>
      </div>
    </main>
  );
}
