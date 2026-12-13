import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { SetupForm } from "./SetupForm";

/** First screen after a new Google sign-in: confirm your name, start a first group. */
export default async function SetupPage() {
  const { me, isGuest } = await requireUser();
  if (isGuest || me.onboarded) redirect("/");
  return <SetupForm id={me.id} name={me.name === "You" ? "" : me.name} imageUrl={me.imageUrl} />;
}
