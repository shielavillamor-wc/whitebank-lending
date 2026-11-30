/**
 * Whether the session cookie carries `Secure` (reviewer-docker design D3). Fails safe:
 * only an exact "false" turns it off; unset follows NODE_ENV; any other value keeps it on,
 * so a typo never weakens it.
 */
export function cookieSecure(env: { COOKIE_SECURE?: string; NODE_ENV?: string }): boolean {
  const flag = env.COOKIE_SECURE;
  if (flag === "false") return false;
  if (flag === undefined) return env.NODE_ENV === "production";
  return true;
}
