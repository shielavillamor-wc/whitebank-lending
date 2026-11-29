import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic sign-in redirect only (design D1). The API's 401 on every call is the real check.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.get("wb_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico$|login(?:/|$)).*)"],
};
