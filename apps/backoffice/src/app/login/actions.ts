"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { clientAddress } from "@/lib/client-address";
import { clearSession, setSession } from "@/lib/session";

export interface SignInState {
  error?: string;
  username?: string;
}

/**
 * Signs in against the API and keeps the token in an httpOnly cookie. Forwards the client address
 * only when a trusted reverse proxy recorded it (TRUSTED_PROXY_HOPS), never a browser-supplied header.
 */
export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { error: "Enter your username and password.", username };

  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? "0");
  const ip = clientAddress((await headers()).get("x-forwarded-for"), hops);
  const res = await apiFetch<{ accessToken: string; expiresAt: string }>("/auth/login", {
    method: "POST",
    body: { username, password },
    headers: ip ? { "x-forwarded-for": ip } : {},
  });
  if (!res.ok) return { error: res.problem.detail, username };

  await setSession(res.data.accessToken, res.data.expiresAt);
  redirect("/queue");
}

export async function signOut(): Promise<void> {
  await clearSession();
  redirect("/login");
}
