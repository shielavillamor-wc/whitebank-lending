import { peso } from "./format";

/**
 * Wording for the confirmation dialogs (confirm-consequential-actions design D3). Pure: figures
 * come from data already on the page and are only formatted, never computed. A clause whose
 * figure is missing is dropped rather than shown wrong.
 */
export interface ConfirmMessage {
  title: string;
  body: string;
  tone: "primary" | "danger";
}

interface TermsLike {
  amountCentavos: string | null | undefined;
  tenorMonths: number | null | undefined;
}

function terms(t: TermsLike | null | undefined): string | null {
  if (!t?.amountCentavos || !t.tenorMonths) return null;
  return `${peso(t.amountCentavos)} over ${t.tenorMonths} months`;
}

function sentence(...parts: (string | null | false | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function retryDecisionMessage(): ConfirmMessage {
  return {
    title: "Run the decision again?",
    body: "This writes a new decision record with the current simulated bureau and AML results.",
    tone: "primary",
  };
}

export function recommendMessage(input: {
  action: "APPROVE" | "COUNTER_OFFER" | "DECLINE";
  requested: TermsLike | null;
  counterOffer?: TermsLike | null;
  overrideReason?: string | null;
  declineReason?: string | null;
}): ConfirmMessage {
  const toApprover = "The case goes to an approver.";
  if (input.action === "DECLINE") {
    return {
      title: "Recommend decline?",
      body: sentence(input.declineReason ? `You recommend declining for reason ${input.declineReason}.` : "You recommend declining.", toApprover),
      tone: "danger",
    };
  }
  if (input.action === "APPROVE") {
    const t = terms(input.requested);
    return {
      title: "Submit recommendation?",
      body: sentence(t ? `You recommend approving ${t} as requested.` : "You recommend approving as requested.", toApprover),
      tone: "primary",
    };
  }
  const t = terms(input.counterOffer);
  const lead = t ? `You recommend a counter-offer of ${t}` : "You recommend a counter-offer";
  const reason = input.overrideReason ? ` with override reason ${input.overrideReason}` : "";
  return { title: "Submit recommendation?", body: sentence(`${lead}${reason}.`, toApprover), tone: "primary" };
}

export function approvalMessage(input: {
  action: "APPROVE" | "DECLINE" | "RETURN";
  recommended: TermsLike | null;
  aboveThreshold: boolean;
  declineReason?: string | null;
}): ConfirmMessage {
  if (input.action === "DECLINE") {
    return {
      title: "Decline this application?",
      body: sentence(input.declineReason ? `You decline for reason ${input.declineReason}.` : "You decline the application.", "This can't be undone in the MVP."),
      tone: "danger",
    };
  }
  if (input.action === "RETURN") {
    return { title: "Return to the officer?", body: "The case goes back to the officer with your note.", tone: "primary" };
  }
  const t = terms(input.recommended);
  const lead = t ? `You approve ${t}` : "You approve the recommended terms";
  return { title: "Approve this loan?", body: `${lead}${input.aboveThreshold ? " as the required second approval" : ""}.`, tone: "primary" };
}

export function acceptOfferMessage(): ConfirmMessage {
  return {
    title: "Record acceptance and e-signature?",
    body: "SIMULATED: this records the borrower accepting the approved terms and e-signing the agreement, disclosure statement and promissory note.",
    tone: "primary",
  };
}

export function submitBookingMessage(): ConfirmMessage {
  return {
    title: "Submit booking for checker?",
    body: "This issues the core and payout idempotency keys. A different user must approve the booking.",
    tone: "primary",
  };
}

export function approveBookingMessage(input: { netProceedsCentavos?: string | null; destination?: string | null }): ConfirmMessage {
  const pay = input.netProceedsCentavos
    ? `pays ${peso(input.netProceedsCentavos)}${input.destination ? ` to ${input.destination}` : ""}`
    : input.destination
      ? `pays the net proceeds to ${input.destination}`
      : "pays out the net proceeds";
  return {
    title: "Approve booking?",
    body: `This creates the loan account and ${pay} (SIMULATED).`,
    tone: "primary",
  };
}

export function retryBookingMessage(input: { attempts?: number | null }): ConfirmMessage {
  const attempt = typeof input.attempts === "number" ? ` as attempt ${input.attempts + 1}` : "";
  return {
    title: "Retry booking?",
    body: `This retries the booking${attempt} with the same keys: never a second account or payout.`,
    tone: "primary",
  };
}
