import { isIP } from "node:net";

/**
 * The client address to forward to the API's sign-in limit (design D1). The browser can send its
 * own X-Forwarded-For, so nothing is trusted unless `hops` reverse proxies in front of the
 * backoffice append the real address: then the entry `hops`-th from the right is the one the
 * outermost trusted proxy recorded. Anything else returns null (forward nothing).
 */
export function clientAddress(header: string | null | undefined, hops: number): string | null {
  if (!header || !Number.isInteger(hops) || hops <= 0) return null;
  const entries = header.split(",").map((e) => e.trim());
  if (entries.length < hops) return null;
  const candidate = entries[entries.length - hops];
  return candidate && isIP(candidate) ? candidate : null;
}
