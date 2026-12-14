import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Cheap first gate: no session cookie means send them to the intro/sign-in screen.
 * Invite links are remembered so sign-in brings them straight back.
 * Pages still verify the session properly on the server (see lib/session.ts).
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/welcome", request.url);
    const { pathname } = request.nextUrl;
    if (pathname.startsWith("/join/")) url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the welcome screen, auth API, Next internals, static files and
  // the link-preview image (crawlers like LinkedIn's and WhatsApp's never have a session).
  matcher: ["/((?!welcome|api/auth|_next/|opengraph-image|favicon\\.ico|.*\\.[a-z0-9]+$).*)"],
};
