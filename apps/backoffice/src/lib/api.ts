import "server-only";
import type { Role } from "@whitebank/core";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getToken } from "./session";

export interface FieldError {
  field: string;
  message: string;
}

/** RFC 9457 problem body as the API returns it. */
export interface Problem {
  status: number;
  title?: string;
  detail: string;
  errors?: FieldError[];
}

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; problem: Problem };

export function apiUrl(): string {
  return process.env.API_URL || "http://localhost:4000";
}

/** One API call from the backoffice server. Never throws for HTTP errors. */
export async function apiFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { accept: "application/json, application/problem+json", ...init.headers };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${apiUrl()}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 503, problem: { status: 503, detail: "The lending API is not reachable. Try again in a moment." } };
  }
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (res.ok) return { ok: true, status: res.status, data: parsed as T };
  const problem = (parsed && typeof parsed === "object" ? parsed : {}) as Partial<Problem>;
  return {
    ok: false,
    status: res.status,
    problem: { status: res.status, title: problem.title, detail: problem.detail ?? `Request failed (${res.status}).`, errors: problem.errors },
  };
}

/** Authenticated call with the session token; an expired or missing session goes back to sign-in. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const token = await getToken();
  if (!token) redirect("/login");
  const result = await apiFetch<T>(path, { ...init, token });
  if (!result.ok && result.status === 401) redirect("/login?expired=1");
  return result;
}

/** Read that must succeed (404 handled by the caller via `apiOptional`). */
export async function apiRead<T>(path: string): Promise<T> {
  const r = await api<T>(path);
  if (!r.ok) throw new Error(`${path}: ${r.problem.detail}`);
  return r.data;
}

/** Read where 404 (or a 403 the caller anticipated) means "not available": returns null. */
export async function apiOptional<T>(path: string): Promise<T | null> {
  const r = await api<T>(path);
  if (r.ok) return r.data;
  if (r.status === 404 || r.status === 403) return null;
  throw new Error(`${path}: ${r.problem.detail}`);
}

export interface Me {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  authorityLimitCentavos: string | null;
  approvableGrades: string[] | null;
}

/** The signed-in user, once per request. */
export const getMe = cache(async (): Promise<Me> => apiRead<Me>("/auth/me"));
