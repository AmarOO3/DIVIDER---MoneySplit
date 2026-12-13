import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { SetupForm } from "./SetupForm";

/** First screen after a new Google sign-in: confirm your name, start a first group. */
export default async function SetupPage() {
  const { profile, isGuest } = await requireUser();
  if (isGuest || profile.onboarded) redirect("/");
  return <SetupForm id={profile.avatarId} name={profile.name === "You" ? "" : profile.name} imageUrl={profile.imageUrl} />;
}
