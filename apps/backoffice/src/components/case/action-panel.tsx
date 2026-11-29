"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { formatPeso } from "@whitebank/core";
import { useActionState, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  acceptOffer, approvalDecision, approveBooking, recommend, requestInfo, retryBooking, retryDecision, simulateUpload, submitBooking,
  type ActionResult,
} from "@/app/actions";
import { Alert } from "@/components/ui/alert";
import { SimulatedTag } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, FieldError, Input, Select, Textarea } from "@/components/ui/form";
import { toCentavos } from "@/lib/format";
import type { CaseAction } from "@/lib/roles";
import type { Product, Recommendation, ReviewCodes } from "@/lib/types";

export interface PanelProps {
  applicationId: string;
  actions: CaseAction[];
  codes: ReviewCodes | null;
  product: Product | null;
  openRequestId: string | null;
  latestRecommendation: Recommendation | null;
}

/** Only the actions this role can take in this status (design D7). The API decides; refusals are shown as returned. */
export function ActionPanel(p: PanelProps) {
  if (p.actions.length === 0) return null;
  return (
    <Card data-testid="action-panel">
      <CardTitle>Next action</CardTitle>
      <div className="space-y-5">
        {p.actions.includes("RETRY_DECISION") && <OneClick label="Retry decision" action={retryDecision.bind(null, p.applicationId)} />}
        {p.actions.includes("REQUEST_INFO") && <RequestInfoForm {...p} />}
        {p.actions.includes("SIMULATE_UPLOAD") && p.openRequestId && (
          <OneClick
            label="Simulate borrower upload"
            note={<>The borrower channel is not in the MVP; this stands in for the upload and runs the statement analysis. <SimulatedTag /></>}
            action={simulateUpload.bind(null, p.applicationId, p.openRequestId)}
          />
        )}
        {p.actions.includes("RECOMMEND") && <RecommendForm {...p} />}
        {p.actions.includes("APPROVAL_DECISION") && <ApprovalForm {...p} />}
        {p.actions.includes("ACCEPT_OFFER") && (
          <OneClick
            label="Simulate offer acceptance and e-signature"
            note={<>Stands in for the borrower accepting and e-signing the agreement, disclosure statement and promissory note. <SimulatedTag provider="SimESign" /></>}
            action={acceptOffer.bind(null, p.applicationId)}
          />
        )}
        {p.actions.includes("SUBMIT_BOOKING") && <OneClick label="Submit booking for checker" note="Issues the core and payout idempotency keys. A different user must approve." action={submitBooking.bind(null, p.applicationId)} />}
        {p.actions.includes("APPROVE_BOOKING") && <OneClick label="Approve booking" note="Creates the loan account in core and pays out the net proceeds." action={approveBooking.bind(null, p.applicationId)} />}
        {p.actions.includes("RETRY_BOOKING") && <OneClick label="Retry booking" note="Reuses the same keys: never a second account or payout." action={retryBooking.bind(null, p.applicationId)} />}
      </div>
    </Card>
  );
}

function Result({ state }: { state: ActionResult }) {
  if (!state) return null;
  if (!state.ok) return <Alert tone="error">{state.detail}</Alert>;
  return null;
}

function OneClick({ label, note, action }: { label: string; note?: React.ReactNode; action: (prev: ActionResult) => Promise<ActionResult> }) {
  const [state, run, pending] = useActionState<ActionResult>(action, null);
  return (
    <form action={run} className="space-y-2">
      {note && <p className="text-xs text-slate-600">{note}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Working…" : label}</Button>
      <Result state={state} />
    </form>
  );
}

function RequestInfoForm({ applicationId, codes }: PanelProps) {
  const [state, run, pending] = useActionState<ActionResult, FormData>(requestInfo.bind(null, applicationId), null);
  const fieldError = (f: string) => (state && !state.ok ? state.fieldErrors[f] : undefined);
  return (
    <form action={run} className="space-y-3" aria-label="Request information">
      <p className="text-sm font-semibold">Request information</p>
      <fieldset className="space-y-1">
        {(codes?.infoItems ?? []).map((i) => (
          <label key={i.code} className="flex items-center gap-2 text-sm">
            <Checkbox name="items" value={i.code} /> {i.label}
          </label>
        ))}
        <FieldError>{fieldError("items")}</FieldError>
      </fieldset>
      <Field label="Due in" htmlFor="dueInDays" error={fieldError("dueInDays")}>
        <Select id="dueInDays" name="dueInDays" defaultValue="3">
          <option value="3">3 days</option>
          <option value="5">5 days</option>
        </Select>
      </Field>
      <Field label="Message to the borrower (optional)" htmlFor="message">
        <Textarea id="message" name="message" />
      </Field>
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Request information"}</Button>
      {state && !state.ok && Object.keys(state.fieldErrors).length === 0 && <Alert tone="error">{state.detail}</Alert>}
    </form>
  );
}

const RATIONALE = "Write a rationale of 10 to 4,000 characters.";

function recommendSchema(product: Product | null) {
  return z
    .object({
      action: z.enum(["APPROVE", "COUNTER_OFFER", "DECLINE"]),
      amount: z.string().optional(),
      tenorMonths: z.string().optional(),
      overrideReason: z.string().optional(),
      declineReason: z.string().optional(),
      rationale: z.string().trim().min(10, RATIONALE).max(4000, RATIONALE),
    })
    .superRefine((v, ctx) => {
      if (v.action === "COUNTER_OFFER" && product) {
        const c = v.amount ? toCentavos(v.amount) : null;
        const min = BigInt(product.minAmountCentavos);
        const max = BigInt(product.maxAmountCentavos);
        if (c === null || BigInt(c) < min || BigInt(c) > max) {
          ctx.addIssue({ code: "custom", path: ["amount"], message: `Amount must be between ${formatPeso(min)} and ${formatPeso(max)}.` });
        }
        const t = Number(v.tenorMonths);
        if (!/^\d+$/.test(v.tenorMonths ?? "") || t < product.minTenorMonths || t > product.maxTenorMonths) {
          ctx.addIssue({ code: "custom", path: ["tenorMonths"], message: `Tenor must be ${product.minTenorMonths} to ${product.maxTenorMonths} months.` });
        }
      }
      if (v.action === "DECLINE" && !v.declineReason) ctx.addIssue({ code: "custom", path: ["declineReason"], message: "Pick a decline reason." });
    });
}

type RecommendValues = z.input<ReturnType<typeof recommendSchema>>;

function RecommendForm({ applicationId, codes, product }: PanelProps) {
  const [pending, start] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, watch, setError, formState: { errors } } = useForm<RecommendValues>({
    resolver: zodResolver(recommendSchema(product)),
    defaultValues: { action: "COUNTER_OFFER", amount: "", tenorMonths: "", overrideReason: "", declineReason: "", rationale: "" },
  });
  const action = watch("action");

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    start(async () => {
      const result = await recommend(applicationId, {
        action: v.action,
        ...(v.action === "COUNTER_OFFER" ? { amountCentavos: toCentavos(v.amount ?? "") ?? "", tenorMonths: Number(v.tenorMonths) } : {}),
        ...(v.action !== "DECLINE" && v.overrideReason ? { overrideReason: v.overrideReason } : {}),
        ...(v.action === "DECLINE" ? { declineReason: v.declineReason } : {}),
        rationale: v.rationale,
      });
      if (result && !result.ok) {
        const mapped: Record<string, keyof RecommendValues> = { amountCentavos: "amount", tenorMonths: "tenorMonths", overrideReason: "overrideReason", declineReason: "declineReason", rationale: "rationale" };
        let any = false;
        for (const [f, m] of Object.entries(result.fieldErrors)) if (mapped[f]) { setError(mapped[f], { message: m }); any = true; }
        if (!any) setFormError(result.detail);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} className="space-y-3 border-t border-lavender pt-4" aria-label="Recommend" noValidate>
      <p className="text-sm font-semibold">Recommend</p>
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Recommendation" htmlFor="rec-action">
        <Select id="rec-action" {...register("action")}>
          <option value="APPROVE">Approve as requested</option>
          <option value="COUNTER_OFFER">Counter-offer</option>
          <option value="DECLINE">Decline</option>
        </Select>
      </Field>
      {action === "COUNTER_OFFER" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount (₱)" htmlFor="rec-amount" error={errors.amount?.message}>
            <Input id="rec-amount" inputMode="decimal" {...register("amount")} />
          </Field>
          <Field label="Tenor (months)" htmlFor="rec-tenor" error={errors.tenorMonths?.message}>
            <Input id="rec-tenor" inputMode="numeric" {...register("tenorMonths")} />
          </Field>
        </div>
      )}
      {action !== "DECLINE" && (
        <Field label="Override reason (if the terms differ)" htmlFor="rec-override" error={errors.overrideReason?.message}>
          <Select id="rec-override" {...register("overrideReason")}>
            <option value="">None</option>
            {(codes?.overrideReasons ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
          </Select>
        </Field>
      )}
      {action === "DECLINE" && (
        <Field label="Decline reason" htmlFor="rec-decline" error={errors.declineReason?.message}>
          <Select id="rec-decline" {...register("declineReason")}>
            <option value="">Choose…</option>
            {(codes?.declineReasons ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Rationale" htmlFor="rec-rationale" error={errors.rationale?.message}>
        <Textarea id="rec-rationale" {...register("rationale")} />
      </Field>
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit recommendation"}</Button>
    </form>
  );
}

function ApprovalForm({ applicationId, codes, latestRecommendation }: PanelProps) {
  const [state, run, pending] = useActionState<ActionResult, FormData>(approvalDecision.bind(null, applicationId), null);
  const [choice, setChoice] = useState<"APPROVE" | "DECLINE" | "RETURN">(latestRecommendation?.action === "DECLINE" ? "DECLINE" : "APPROVE");
  const above = latestRecommendation?.overrideLevel === "ABOVE";
  const fieldError = (f: string) => (state && !state.ok ? state.fieldErrors[f] : undefined);
  return (
    <form action={run} className="space-y-3" aria-label="Approver decision">
      <p className="text-sm font-semibold">Approver decision</p>
      {above && (
        <Alert tone="warn">Override above threshold – your approval is the required second approval.</Alert>
      )}
      <Field label="Decision" htmlFor="ap-action">
        <Select id="ap-action" name="action" value={choice} onChange={(e) => setChoice(e.target.value as typeof choice)}>
          {latestRecommendation?.action !== "DECLINE" && <option value="APPROVE">Approve</option>}
          <option value="DECLINE">Decline</option>
          <option value="RETURN">Return to officer</option>
        </Select>
      </Field>
      {choice === "APPROVE" && above && (
        <div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox name="overrideAcknowledged" required /> I am the required second approval
          </label>
          <FieldError>{fieldError("overrideAcknowledged")}</FieldError>
        </div>
      )}
      {choice === "DECLINE" && (
        <Field label="Decline reason" htmlFor="ap-decline" error={fieldError("declineReason")}>
          <Select id="ap-decline" name="declineReason" defaultValue={latestRecommendation?.declineReason ?? ""}>
            <option value="">Choose…</option>
            {(codes?.declineReasons ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
          </Select>
        </Field>
      )}
      {choice === "RETURN" && (
        <Field label="Note to the officer" htmlFor="ap-note" error={fieldError("note")}>
          <Textarea id="ap-note" name="note" />
        </Field>
      )}
      <Button type="submit" variant={choice === "DECLINE" ? "danger" : "primary"} disabled={pending}>
        {pending ? "Submitting…" : choice === "APPROVE" ? "Approve" : choice === "DECLINE" ? "Decline" : "Return to officer"}
      </Button>
      {state && !state.ok && Object.keys(state.fieldErrors).length === 0 && <Alert tone="error">{state.detail}</Alert>}
    </form>
  );
}
