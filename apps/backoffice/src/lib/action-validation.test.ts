import { describe, expect, it } from "vitest";
import {
  approvalFieldErrors, DECLINE_REASON_NEEDED, NOTE_NEEDED, OVERRIDE_REASON_NEEDED, OVERRIDE_REASON_NOT_ALLOWED, overrideReasonError, SECOND_APPROVAL_NEEDED,
} from "./action-validation";

const requested = { amountCentavos: "20000000", tenorMonths: 36 };

describe("recommendation override rule (design D2)", () => {
  it("needs a reason when a counter-offer changes the requested terms", () => {
    const counterOffer = { amountCentavos: "12000000", tenorMonths: 36 };
    expect(overrideReasonError({ action: "COUNTER_OFFER", requested, counterOffer, overrideReason: "" })).toBe(OVERRIDE_REASON_NEEDED);
    expect(overrideReasonError({ action: "COUNTER_OFFER", requested, counterOffer: { ...requested, tenorMonths: 24 }, overrideReason: undefined }))
      .toBe(OVERRIDE_REASON_NEEDED);
  });

  it("refuses a reason when the terms are the requested ones", () => {
    expect(overrideReasonError({ action: "APPROVE", requested, counterOffer: null, overrideReason: "O01" })).toBe(OVERRIDE_REASON_NOT_ALLOWED);
    expect(overrideReasonError({ action: "COUNTER_OFFER", requested, counterOffer: requested, overrideReason: "O01" })).toBe(OVERRIDE_REASON_NOT_ALLOWED);
  });

  it("accepts valid input", () => {
    expect(overrideReasonError({ action: "COUNTER_OFFER", requested, counterOffer: { amountCentavos: "12000000", tenorMonths: 36 }, overrideReason: "O06" }))
      .toBeNull();
    expect(overrideReasonError({ action: "APPROVE", requested, counterOffer: null, overrideReason: "" })).toBeNull();
    expect(overrideReasonError({ action: "DECLINE", requested, counterOffer: null, overrideReason: "" })).toBeNull();
    // Terms not valid yet: their own field errors come first.
    expect(overrideReasonError({ action: "COUNTER_OFFER", requested, counterOffer: null, overrideReason: "" })).toBeNull();
  });
});

describe("approver form field rules (design D2)", () => {
  const base = { aboveThreshold: false, acknowledged: false, declineReason: "", note: "" };

  it("needs the tick for an above-threshold approval", () => {
    expect(approvalFieldErrors({ ...base, action: "APPROVE", aboveThreshold: true })).toEqual({ overrideAcknowledged: SECOND_APPROVAL_NEEDED });
    expect(approvalFieldErrors({ ...base, action: "APPROVE", aboveThreshold: true, acknowledged: true })).toEqual({});
    expect(approvalFieldErrors({ ...base, action: "APPROVE" })).toEqual({});
  });

  it("needs a decline reason and a return note", () => {
    expect(approvalFieldErrors({ ...base, action: "DECLINE" })).toEqual({ declineReason: DECLINE_REASON_NEEDED });
    expect(approvalFieldErrors({ ...base, action: "DECLINE", declineReason: "D01" })).toEqual({});
    expect(approvalFieldErrors({ ...base, action: "RETURN", note: "   " })).toEqual({ note: NOTE_NEEDED });
    expect(approvalFieldErrors({ ...base, action: "RETURN", note: "Please verify the employer." })).toEqual({});
  });
});
