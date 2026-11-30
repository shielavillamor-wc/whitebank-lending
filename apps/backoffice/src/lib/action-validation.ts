import { classifyOverride } from "@whitebank/core";

/**
 * Field checks the case page runs before it opens a confirmation dialog
 * (confirm-consequential-actions design D2). They mirror the API's field rules, with its wording
 * where the API has one; the API still validates everything, and role, status, authority and
 * maker-checker are only ever decided there.
 */

export const OVERRIDE_REASON_NEEDED = "This recommendation differs from the requested terms; pick an override reason.";
export const OVERRIDE_REASON_NOT_ALLOWED = "These are the requested terms, so there is no override to justify.";
export const SECOND_APPROVAL_NEEDED = "Tick to confirm your approval is the required second approval.";
export const DECLINE_REASON_NEEDED = "Pick a decline reason.";
export const NOTE_NEEDED = "Write a note for the officer.";

/**
 * The override-reason rule of a recommendation, using the API's own `classifyOverride`.
 * `counterOffer` is the entered terms in centavos and months, or null when they are not valid yet
 * (their own field errors then come first).
 */
export function overrideReasonError(input: {
  action: "APPROVE" | "COUNTER_OFFER" | "DECLINE";
  requested: { amountCentavos: string; tenorMonths: number } | null;
  counterOffer: { amountCentavos: string; tenorMonths: number } | null;
  overrideReason: string | null | undefined;
}): string | null {
  if (input.action === "DECLINE" || !input.requested) return null;
  const requested = { amountCentavos: BigInt(input.requested.amountCentavos), tenorMonths: input.requested.tenorMonths };
  let recommended = requested;
  if (input.action === "COUNTER_OFFER") {
    if (!input.counterOffer) return null;
    recommended = { amountCentavos: BigInt(input.counterOffer.amountCentavos), tenorMonths: input.counterOffer.tenorMonths };
  }
  const { override } = classifyOverride(requested, input.action, recommended);
  if (override && !input.overrideReason) return OVERRIDE_REASON_NEEDED;
  if (!override && input.overrideReason) return OVERRIDE_REASON_NOT_ALLOWED;
  return null;
}

export type ApprovalField = "overrideAcknowledged" | "declineReason" | "note";

/** The approver form's field rules for the chosen decision. */
export function approvalFieldErrors(input: {
  action: "APPROVE" | "DECLINE" | "RETURN";
  aboveThreshold: boolean;
  acknowledged: boolean;
  declineReason: string | null | undefined;
  note: string | null | undefined;
}): Partial<Record<ApprovalField, string>> {
  if (input.action === "APPROVE" && input.aboveThreshold && !input.acknowledged) return { overrideAcknowledged: SECOND_APPROVAL_NEEDED };
  if (input.action === "DECLINE" && !input.declineReason) return { declineReason: DECLINE_REASON_NEEDED };
  if (input.action === "RETURN" && !input.note?.trim()) return { note: NOTE_NEEDED };
  return {};
}
