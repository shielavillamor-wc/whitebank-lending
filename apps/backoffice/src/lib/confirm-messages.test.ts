import { describe, expect, it } from "vitest";
import {
  acceptOfferMessage, approvalMessage, approveBookingMessage, recommendMessage, retryBookingMessage, retryDecisionMessage, submitBookingMessage,
} from "./confirm-messages";

describe("confirmation messages (design D3)", () => {
  it("states the F1 booking approval with its figures", () => {
    expect(approveBookingMessage({ netProceedsCentavos: "14700000", destination: "Synthetic Savings ••4410" })).toEqual({
      title: "Approve booking?",
      body: "This creates the loan account and pays ₱147,000.00 to Synthetic Savings ••4410 (SIMULATED).",
      tone: "primary",
    });
  });

  it("states the F2 override approval as the required second approval", () => {
    const m = approvalMessage({ action: "APPROVE", recommended: { amountCentavos: "12000000", tenorMonths: 36 }, aboveThreshold: true });
    expect(m.title).toBe("Approve this loan?");
    expect(m.body).toBe("You approve ₱120,000.00 over 36 months as the required second approval.");
    expect(approvalMessage({ action: "APPROVE", recommended: { amountCentavos: "12000000", tenorMonths: 36 }, aboveThreshold: false }).body)
      .toBe("You approve ₱120,000.00 over 36 months.");
  });

  it("states recommendations with their terms and reason codes", () => {
    expect(recommendMessage({ action: "COUNTER_OFFER", requested: null, counterOffer: { amountCentavos: "12000000", tenorMonths: 36 }, overrideReason: "O06" }).body)
      .toBe("You recommend a counter-offer of ₱120,000.00 over 36 months with override reason O06. The case goes to an approver.");
    expect(recommendMessage({ action: "APPROVE", requested: { amountCentavos: "20000000", tenorMonths: 36 } }).body)
      .toBe("You recommend approving ₱200,000.00 over 36 months as requested. The case goes to an approver.");
    expect(recommendMessage({ action: "DECLINE", requested: null, declineReason: "D02" }).body)
      .toBe("You recommend declining for reason D02. The case goes to an approver.");
  });

  it("drops a clause whose figure is missing instead of showing a wrong one", () => {
    expect(approveBookingMessage({}).body).toBe("This creates the loan account and pays out the net proceeds (SIMULATED).");
    expect(approveBookingMessage({ destination: "Synthetic Savings ••4410" }).body)
      .toBe("This creates the loan account and pays the net proceeds to Synthetic Savings ••4410 (SIMULATED).");
    expect(approvalMessage({ action: "APPROVE", recommended: { amountCentavos: null, tenorMonths: null }, aboveThreshold: false }).body)
      .toBe("You approve the recommended terms.");
    expect(recommendMessage({ action: "COUNTER_OFFER", requested: null, counterOffer: null }).body)
      .toBe("You recommend a counter-offer. The case goes to an approver.");
    expect(retryBookingMessage({}).body).toBe("This retries the booking with the same keys: never a second account or payout.");
    expect(retryBookingMessage({ attempts: 1 }).body).toBe("This retries the booking as attempt 2 with the same keys: never a second account or payout.");
  });

  it("uses the danger tone for declines only", () => {
    expect(approvalMessage({ action: "DECLINE", recommended: null, aboveThreshold: false, declineReason: "D01" })).toMatchObject({
      tone: "danger",
      body: "You decline for reason D01. This can't be undone in the MVP.",
    });
    expect(recommendMessage({ action: "DECLINE", requested: null }).tone).toBe("danger");
    for (const m of [retryDecisionMessage(), acceptOfferMessage(), submitBookingMessage(), approvalMessage({ action: "RETURN", recommended: null, aboveThreshold: false })]) {
      expect(m.tone).toBe("primary");
    }
  });

  it("names the SIMULATED step and gives no figures before the offer and booking exist", () => {
    expect(acceptOfferMessage().body).toMatch(/^SIMULATED: /);
    expect(acceptOfferMessage().body).not.toMatch(/₱/);
    expect(submitBookingMessage().body).not.toMatch(/₱/);
  });
});
