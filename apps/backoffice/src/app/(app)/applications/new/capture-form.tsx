"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { formatPeso } from "@whitebank/core";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { captureApplication } from "@/app/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldError, Input, Select } from "@/components/ui/form";
import { toCentavos } from "@/lib/format";
import type { Applicant, Product } from "@/lib/types";

const CONSENT_MESSAGE = "All three consents are required before submitting.";

/** Same limits and wording as the API (design D8); the API still validates. */
function schema(p: Product) {
  const min = BigInt(p.minAmountCentavos);
  const max = BigInt(p.maxAmountCentavos);
  const amountMessage = `Amount must be between ${formatPeso(min)} and ${formatPeso(max)}.`;
  const tenorMessage = `Tenor must be ${p.minTenorMonths} to ${p.maxTenorMonths} months.`;
  return z.object({
    applicantId: z.string().min(1, "Choose the applicant."),
    amount: z.string().refine((v) => {
      const c = toCentavos(v);
      return c !== null && BigInt(c) >= min && BigInt(c) <= max;
    }, amountMessage),
    tenorMonths: z.string().refine((v) => /^\d+$/.test(v) && Number(v) >= p.minTenorMonths && Number(v) <= p.maxTenorMonths, tenorMessage),
    creditCheck: z.literal(true, CONSENT_MESSAGE),
    dataProcessing: z.literal(true, CONSENT_MESSAGE),
    termsAccepted: z.literal(true, CONSENT_MESSAGE),
  });
}

type Values = z.input<ReturnType<typeof schema>>;

const API_FIELD: Record<string, keyof Values> = {
  applicantId: "applicantId",
  amountCentavos: "amount",
  tenorMonths: "tenorMonths",
  "consent.creditCheck": "creditCheck",
  "consent.dataProcessing": "dataProcessing",
  "consent.termsAccepted": "termsAccepted",
};

export function CaptureForm({ applicants, product }: { applicants: Applicant[]; product: Product }) {
  const [pending, start] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema(product)),
    defaultValues: { applicantId: "", amount: "", tenorMonths: "24", creditCheck: false as never, dataProcessing: false as never, termsAccepted: false as never },
  });

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    start(async () => {
      const result = await captureApplication({
        applicantId: v.applicantId,
        productCode: product.code,
        amountCentavos: toCentavos(v.amount)!,
        tenorMonths: Number(v.tenorMonths),
        consent: { creditCheck: true, dataProcessing: true, termsAccepted: true },
      });
      if (result && !result.ok) {
        setFormError(result.detail);
        for (const [field, message] of Object.entries(result.fieldErrors)) {
          const target = API_FIELD[field];
          if (target) setError(target, { message });
        }
      }
    });
  });

  const consentError = errors.creditCheck?.message ?? errors.dataProcessing?.message ?? errors.termsAccepted?.message;
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Applicant" htmlFor="applicantId" error={errors.applicantId?.message}>
        <Select id="applicantId" aria-invalid={!!errors.applicantId} {...register("applicantId")}>
          <option value="">Choose an applicant…</option>
          {applicants.map((a) => (
            <option key={a.id} value={a.id}>
              {a.fullName} · {a.employer}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (₱)" htmlFor="amount" error={errors.amount?.message}>
          <Input id="amount" inputMode="decimal" placeholder="150,000.00" aria-invalid={!!errors.amount} {...register("amount")} />
        </Field>
        <Field label="Tenor (months)" htmlFor="tenorMonths" error={errors.tenorMonths?.message}>
          <Input id="tenorMonths" inputMode="numeric" aria-invalid={!!errors.tenorMonths} {...register("tenorMonths")} />
        </Field>
      </div>
      <fieldset className="space-y-2 rounded-[10px] border border-lavender p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Consents (terms v3.2)</legend>
        <label className="flex items-center gap-2 text-sm"><Checkbox {...register("creditCheck")} /> Credit bureau check</label>
        <label className="flex items-center gap-2 text-sm"><Checkbox {...register("dataProcessing")} /> Data processing (Data Privacy Act)</label>
        <label className="flex items-center gap-2 text-sm"><Checkbox {...register("termsAccepted")} /> Terms and conditions</label>
        <FieldError>{consentError}</FieldError>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending ? "Submitting and deciding…" : "Submit application"}</Button>
    </form>
  );
}
