import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { googleEnabled } from "@/lib/auth";
import { getSession } from "@/lib/session";
import { SEEN_INTRO_COOKIE } from "@/lib/intro";
import { getGroupByInvite } from "@/lib/queries";
import { Slides, type WelcomeMode } from "./Slides";

/**
 * Intro slides + sign-in. Signed-out visitors land here.
 *   ?replay=1        show the slides from the start (link on the You tab)
 *   ?signin=1        jump to the sign-in slide (from the demo banner)
 *   ?next=/join/...  came from an invite link: sign in, then go back there
 */
export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const sp = await searchParams;
  const replay = sp.replay === "1";
  const signin = sp.signin === "1";
  // Only invite links are allowed as a destination.
  const next = typeof sp.next === "string" && /^\/join\/[\w-]+$/.test(sp.next) ? sp.next : undefined;
  const invite = next ? await getGroupByInvite(next.slice("/join/".length)) : null;

  const session = await getSession();
  const isGuest = Boolean((session?.user as { isAnonymous?: boolean | null } | undefined)?.isAnonymous);
  if (session && !isGuest && next) redirect(next);
  if (session && !replay && !((signin || next) && isGuest)) redirect("/");

  const mode: WelcomeMode = !session ? "signedOut" : isGuest ? "guest" : "signedIn";
  const seen = (await cookies()).get(SEEN_INTRO_COOKIE)?.value === "1";
  const startAt = replay ? 0 : seen || signin || next ? 3 : 0;

  return (
    <Slides
      startAt={startAt}
      mode={mode}
      googleEnabled={googleEnabled}
      next={next}
      invite={invite && { name: invite.name, emoji: invite.emoji }}
    />
  );
}
