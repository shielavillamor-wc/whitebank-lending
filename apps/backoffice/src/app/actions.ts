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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIMULATED_SERVICES = new Set(["credit-bureau", "aml-screening", "statement-analysis", "e-signature", "core-banking", "disbursement"]);
const RECOMMEND_ACTIONS = new Set(["APPROVE", "COUNTER_OFFER", "DECLINE"]);

/** Server Actions are public endpoints: their bound ids come from the client, so check them before building API paths. */
function invalid(detail: string): ActionResult<never> {
  return { ok: false, detail, fieldErrors: {} };
}
const badId = (...ids: string[]) => ids.some((id) => typeof id !== "string" || !UUID.test(id));
const BAD_ID = "That case reference is not valid. Reload the page and try again.";

function failure(problem: Problem): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const e of problem.errors ?? []) fieldErrors[e.field] ??= e.message;
  return { ok: false, detail: problem.detail, fieldErrors };
}

async function call<T>(path: string, method: string, body: unknown, applicationId?: string): Promise<ActionResult<T>> {
  if (applicationId !== undefined && badId(applicationId)) return invalid(BAD_ID);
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
  const body: CaptureInput = {
    applicantId: String(input?.applicantId ?? ""),
    productCode: String(input?.productCode ?? ""),
    amountCentavos: String(input?.amountCentavos ?? ""),
    tenorMonths: Number(input?.tenorMonths),
    consent: {
      creditCheck: input?.consent?.creditCheck === true,
      dataProcessing: input?.consent?.dataProcessing === true,
      termsAccepted: input?.consent?.termsAccepted === true,
    },
  };
  const r = await api<Application>("/applications", { method: "POST", body });
  if (!r.ok) return failure(r.problem);
  revalidatePath("/queue");
  redirect(`/applications/${r.data.id}`);
}

export async function retryDecision(applicationId: string, _prev?: ActionResult): Promise<ActionResult> {
  return call(`/applications/${applicationId}/decision`, "POST", undefined, applicationId);
}

export async function replayDecision(decisionRecordId: string): Promise<ActionResult<Replay>> {
  if (badId(decisionRecordId)) return invalid(BAD_ID);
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
  if (badId(applicationId, requestId)) return invalid(BAD_ID);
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
  if (!input || !RECOMMEND_ACTIONS.has(input.action)) return invalid("Choose approve, counter-offer or decline.");
  // Forward only the known fields; the API validates every value.
  const body: RecommendInput = {
    action: input.action,
    rationale: String(input.rationale ?? ""),
    ...(input.amountCentavos !== undefined ? { amountCentavos: String(input.amountCentavos) } : {}),
    ...(input.tenorMonths !== undefined ? { tenorMonths: Number(input.tenorMonths) } : {}),
    ...(input.overrideReason !== undefined ? { overrideReason: String(input.overrideReason) } : {}),
    ...(input.declineReason !== undefined ? { declineReason: String(input.declineReason) } : {}),
  };
  return call(`/applications/${applicationId}/recommendation`, "POST", body, applicationId);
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
  if (!SIMULATED_SERVICES.has(service)) return invalid("Unknown simulator.");
  const r = await api(`/simulators/${service}`, { method: "PUT", body: { mode: String(form.get("mode") ?? "") } });
  if (!r.ok) return failure(r.problem);
  revalidatePath("/simulators");
  refresh();
  return { ok: true, data: r.data };
}
