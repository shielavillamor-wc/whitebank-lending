import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { TermsSource } from '@whitebank/core';
import { bigintTransformer } from '../transformers';

const money = (name: string, nullable = false) =>
  Column({ name, type: 'bigint', nullable, transformer: bigintTransformer });

/** The signed offer: approved terms plus disclosure figures. Append-only, one per application. */
@Entity('loan_offer')
export class LoanOffer {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @money('amount_centavos') amountCentavos!: bigint;
  @Column({ name: 'tenor_months', type: 'int' }) tenorMonths!: number;
  @Column({ name: 'monthly_rate_pct', type: 'text' }) monthlyRatePct!: string;
  @money('interest_centavos') interestCentavos!: bigint;
  @money('total_repayable_centavos') totalRepayableCentavos!: bigint;
  @money('processing_fee_centavos') processingFeeCentavos!: bigint;
  @money('net_proceeds_centavos') netProceedsCentavos!: bigint;
  @money('instalment_centavos') instalmentCentavos!: bigint;
  @money('last_instalment_centavos') lastInstalmentCentavos!: bigint;
  @Column({ name: 'effective_annual_rate_pct', type: 'text' }) effectiveAnnualRatePct!: string;
  @Column({ name: 'late_payment_penalty', type: 'text' }) latePaymentPenalty!: string;
  @Column({ name: 'terms_source', type: 'text' }) termsSource!: TermsSource;
  @Column({ type: 'text', array: true }) documents!: string[];
  @Column({ name: 'signature_provider', type: 'text' }) signatureProvider!: string;
  @Column({ name: 'signature_simulated' }) signatureSimulated!: boolean;
  @Column({ name: 'envelope_reference', type: 'text' }) envelopeReference!: string;
  @Column({ name: 'signed_at', type: 'timestamptz' }) signedAt!: Date;
  @Column({ name: 'accepted_by_simulation_of', type: 'uuid' }) acceptedBySimulationOf!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

/** Booking state for one application. Keys are immutable (DB trigger); other columns change by action. */
@Entity('booking')
export class Booking {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @Column({ name: 'core_idempotency_key', type: 'text' }) coreIdempotencyKey!: string;
  @Column({ name: 'disbursement_idempotency_key', type: 'text' }) disbursementIdempotencyKey!: string;
  @Column({ name: 'maker_id', type: 'uuid' }) makerId!: string;
  /** Payout destination fixed at submission, so retries always pay and record the same account. */
  @Column({ name: 'destination_account', type: 'text' }) destinationAccount!: string;
  @Column({ name: 'checker_id', type: 'uuid', nullable: true }) checkerId!: string | null;
  @Column({ type: 'int' }) attempts!: number;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @Column({ name: 'account_number', type: 'text', nullable: true }) accountNumber!: string | null;
  @Column({ name: 'payout_reference', type: 'text', nullable: true }) payoutReference!: string | null;
  @money('payout_amount_centavos', true) payoutAmountCentavos!: bigint | null;
  @Column({ name: 'payout_destination', type: 'text', nullable: true }) payoutDestination!: string | null;
  @Column({ name: 'payout_provider', type: 'text', nullable: true }) payoutProvider!: string | null;
  @Column({ name: 'payout_simulated', type: 'boolean', nullable: true }) payoutSimulated!: boolean | null;
  @Column({ name: 'disbursed_at', type: 'timestamptz', nullable: true }) disbursedAt!: Date | null;
  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' }) submittedAt!: Date;
  @Column({ name: 'checked_at', type: 'timestamptz', nullable: true }) checkedAt!: Date | null;
}

/** The loan account the core created. Append-only. */
@Entity('loan_account')
export class LoanAccount {
  @PrimaryColumn({ name: 'account_number', type: 'text' }) accountNumber!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @Column({ name: 'booking_id', type: 'uuid' }) bookingId!: string;
  @money('principal_centavos') principalCentavos!: bigint;
  @money('interest_centavos') interestCentavos!: bigint;
  @money('total_repayable_centavos') totalRepayableCentavos!: bigint;
  @Column({ name: 'tenor_months', type: 'int' }) tenorMonths!: number;
  @Column({ name: 'monthly_rate_pct', type: 'text' }) monthlyRatePct!: string;
  @Column({ name: 'disbursement_date', type: 'date' }) disbursementDate!: string;
  @Column({ name: 'first_due_date', type: 'date' }) firstDueDate!: string;
  @Column({ name: 'maturity_date', type: 'date' }) maturityDate!: string;
  @Column({ type: 'text' }) provider!: string;
  @Column() simulated!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

/** One row of the repayment schedule. Append-only. */
@Entity('repayment_instalment')
export class RepaymentInstalment {
  @PrimaryColumn({ name: 'account_number', type: 'text' }) accountNumber!: string;
  @PrimaryColumn({ type: 'int' }) number!: number;
  @Column({ name: 'due_date', type: 'date' }) dueDate!: string;
  @money('principal_centavos') principalCentavos!: bigint;
  @money('interest_centavos') interestCentavos!: bigint;
  @money('total_centavos') totalCentavos!: bigint;
}
