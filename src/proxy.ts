import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Sends people without a session cookie to the login page. This is only a
 * shortcut: every page, search and attachment still checks access itself.
 * Drafts shared by link are left open to anyone with the link (ADR 0007).
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!login|shared/|api/auth|api/health|_next/static|_next/image|favicon.ico|.*\\.svg$).*)"],
};
