import "server-only";
import { cookies } from "next/headers";

/** httpOnly session cookie holding the API token; the browser can never read it (design D1). */
export const SESSION_COOKIE = "wb_session";

export async function getToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Only callable from Server Actions or Route Handlers. */
export async function setSession(token: string, expiresAt: string): Promise<void> {
  const EIGHT_HOURS = 8 * 60 * 60; // the API's token lifetime
  const remaining = Math.floor((Date.parse(expiresAt) - Date.now()) / 1000);
  const maxAge = Number.isFinite(remaining) ? Math.min(Math.max(0, remaining), EIGHT_HOURS) : EIGHT_HOURS;
  (await cookies()).set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
