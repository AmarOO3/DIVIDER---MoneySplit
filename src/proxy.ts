import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Cheap first gate: no session cookie means send them to the intro/sign-in screen.
 * Pages still verify the session properly on the server (see lib/session.ts).
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/welcome", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the welcome screen, auth API, Next internals and static files.
  matcher: ["/((?!welcome|api/auth|_next/|favicon\\.ico|.*\\.[a-z0-9]+$).*)"],
};
