import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, unknown>();
let incoming = new Headers();

vi.mock("next/headers", () => ({
  headers: async () => incoming,
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { value: (jar.get(n) as { value: string }).value } : undefined),
    set: (c: { name: string }) => jar.set(c.name, c),
    delete: (n: string) => jar.delete(n),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { signIn } = await import("./actions");

function form(username: string, password: string) {
  const f = new FormData();
  f.set("username", username);
  f.set("password", password);
  return f;
}

function stubApi(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  return calls;
}

describe("signIn", () => {
  beforeEach(() => {
    jar.clear();
    incoming = new Headers();
    delete process.env.TRUSTED_PROXY_HOPS;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the API 429 detail (scenario "Sign-in rate limit shown")', async () => {
    stubApi(429, { status: 429, detail: "Too many sign-in attempts. Wait a minute and try again." });
    expect(await signIn({}, form("paolo.tan", "whitebank-demo"))).toEqual({
      error: "Too many sign-in attempts. Wait a minute and try again.", username: "paolo.tan",
    });
    expect(jar.size).toBe(0);
  });

  it("shows the API 401 detail and creates no session", async () => {
    stubApi(401, { status: 401, detail: "Invalid username or password" });
    expect((await signIn({}, form("paolo.tan", "nope"))).error).toBe("Invalid username or password");
    expect(jar.size).toBe(0);
  });

  it("sets an httpOnly session cookie and redirects on success", async () => {
    stubApi(200, { accessToken: "tok", expiresAt: new Date(Date.now() + 3600_000).toISOString() });
    await expect(signIn({}, form("paolo.tan", "whitebank-demo"))).rejects.toMatchObject({ to: "/queue" });
    expect(jar.get("wb_session")).toMatchObject({ value: "tok", httpOnly: true, sameSite: "lax", path: "/" });
  });

  it('never forwards a browser-supplied X-Forwarded-For (scenario "Client-supplied forwarded address is not trusted")', async () => {
    incoming = new Headers({ "x-forwarded-for": "198.51.100.7" });
    let calls = stubApi(401, { detail: "Invalid username or password" });
    await signIn({}, form("paolo.tan", "x"));
    expect(new Headers(calls[0].init.headers as HeadersInit).get("x-forwarded-for")).toBeNull();

    process.env.TRUSTED_PROXY_HOPS = "1";
    incoming = new Headers({ "x-forwarded-for": "198.51.100.7, 203.0.113.10" });
    calls = stubApi(401, { detail: "Invalid username or password" });
    await signIn({}, form("paolo.tan", "x"));
    expect(new Headers(calls[0].init.headers as HeadersInit).get("x-forwarded-for")).toBe("203.0.113.10");
  });
});
