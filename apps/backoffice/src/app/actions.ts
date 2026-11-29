"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { api, type Problem } from "@/lib/api";
import type { Application, Replay } from "@/lib/types";

/**
 * Every change goes through these Server Actions (design D3): the backoffice server calls the API
 * with the session token, and the API decides. Refusals come back with the API's own detail.
 */
export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; detail: string; fieldErrors: Record<string, string> }
  | null;

function failure(problem: Problem): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const e of problem.errors ?? []) fieldErrors[e.field] ??= e.message;
  return { ok: false, detail: problem.detail, fieldErrors };
}

async function call<T>(path: string, method: string, body: unknown, applicationId?: string): Promise<ActionResult<T>> {
  const r = await api<T>(path, { method, body });
  if (!r.ok) return failure(r.problem);
  if (applicationId) revalidatePath(`/applications/${applicationId}`);
  refresh();
  return { ok: true, data: r.data };
}

// ---------- capture and decision ----------

export interface CaptureInput {
  applicantId: string;
  productCode: string;
  amountCentavos: string;
  tenorMonths: number;
  consent: { creditCheck: boolean; dataProcessing: boolean; termsAccepted: boolean };
}

export async function captureApplication(input: CaptureInput): Promise<ActionResult<Application>> {
  const r = await api<Application>("/applications", { method: "POST", body: input });
  if (!r.ok) return failure(r.problem);
  revalidatePath("/queue");
  redirect(`/applications/${r.data.id}`);
}

export async function retryDecision(applicationId: string, _prev?: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/decision`, "POST", undefined, applicationId);
}

export async function replayDecision(decisionRecordId: string): Promise<ActionResult<Replay>> {
  const r = await api<Replay>(`/decision-records/${decisionRecordId}/replay`);
  return r.ok ? { ok: true, data: r.data } : failure(r.problem);
}

// ---------- referral review and approval ----------

export async function requestInfo(applicationId: string, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return call(
    `/applications/${applicationId}/info-requests`,
    "POST",
    { items: form.getAll("items").map(String), dueInDays: Number(form.get("dueInDays")), message: String(form.get("message") ?? "") || undefined },
    applicationId,
  );
}

export async function simulateUpload(applicationId: string, requestId: string, _prev: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/info-requests/${requestId}/simulated-upload`, "POST", undefined, applicationId);
}

export interface RecommendInput {
  action: "APPROVE" | "COUNTER_OFFER" | "DECLINE";
  amountCentavos?: string;
  tenorMonths?: number;
  overrideReason?: string;
  declineReason?: string;
  rationale: string;
}

export async function recommend(applicationId: string, input: RecommendInput): Promise<ActionResult> {
  return call(`/applications/${applicationId}/recommendation`, "POST", input, applicationId);
}

export async function approvalDecision(applicationId: string, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const action = String(form.get("action") ?? "");
  const body: Record<string, unknown> = { action };
  if (action === "DECLINE") body.declineReason = String(form.get("declineReason") ?? "") || undefined;
  if (action === "RETURN") body.note = String(form.get("note") ?? "");
  if (action === "APPROVE") body.overrideAcknowledged = form.get("overrideAcknowledged") === "on";
  return call(`/applications/${applicationId}/approval-decision`, "POST", body, applicationId);
}

// ---------- offer and booking ----------

export async function acceptOffer(applicationId: string, _prev: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/simulated-acceptance`, "POST", undefined, applicationId);
}

export async function submitBooking(applicationId: string, _prev: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/booking`, "POST", undefined, applicationId);
}

export async function approveBooking(applicationId: string, _prev: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/booking/approve`, "POST", undefined, applicationId);
}

export async function retryBooking(applicationId: string, _prev: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/booking/retry`, "POST", undefined, applicationId);
}

// ---------- simulators ----------

export async function setSimulatorMode(service: string, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const r = await api(`/simulators/${service}`, { method: "PUT", body: { mode: String(form.get("mode") ?? "") } });
  if (!r.ok) return failure(r.problem);
  revalidatePath("/simulators");
  refresh();
  return { ok: true, data: r.data };
}
