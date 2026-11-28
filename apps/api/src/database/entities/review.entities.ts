import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { CreditDeclineReason, InfoItem, OverrideLevel, OverrideReason, RecommendationAction } from '@whitebank/core';
import { bigintTransformer } from '../transformers';

/** Stored statement analysis, or the reason it was unavailable (design D4). */
export type StoredAnalysis =
  | {
      available: true;
      provider: string;
      simulated: boolean;
      reference: string;
      months: number;
      averageSalaryCreditCentavos: string;
      recurringObligationsCentavos: string;
      returnedItems: number;
      gamblingOrLendingApps: boolean;
    }
  | { available: false; provider: string; simulated: boolean; reason: 'OUTAGE' | 'TIMEOUT' };

@Entity('info_request')
export class InfoRequest {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @Column({ type: 'text', array: true }) items!: InfoItem[];
  @Column({ type: 'text', nullable: true }) message!: string | null;
  @Column({ name: 'due_date', type: 'date' }) dueDate!: string;
  @Column({ type: 'text' }) status!: 'OPEN' | 'FULFILLED';
  @Column({ name: 'requested_by', type: 'uuid' }) requestedBy!: string;
  @CreateDateColumn({ name: 'requested_at', type: 'timestamptz' }) requestedAt!: Date;
  @Column({ name: 'fulfilled_at', type: 'timestamptz', nullable: true }) fulfilledAt!: Date | null;
  @Column({ type: 'jsonb', nullable: true }) analysis!: StoredAnalysis | null;
}

/** Shared approved/recommended terms columns; all null or all set. */
class TermsColumns {
  @Column({ name: 'amount_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer }) amountCentavos!: bigint | null;
  @Column({ name: 'tenor_months', type: 'int', nullable: true }) tenorMonths!: number | null;
  @Column({ name: 'monthly_rate_pct', type: 'text', nullable: true }) monthlyRatePct!: string | null;
  @Column({ name: 'interest_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer }) interestCentavos!: bigint | null;
  @Column({ name: 'total_repayable_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer })
  totalRepayableCentavos!: bigint | null;
}

/** Append-only officer recommendation. */
@Entity('recommendation')
export class Recommendation extends TermsColumns {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @Column({ name: 'officer_id', type: 'uuid' }) officerId!: string;
  @Column({ type: 'text' }) action!: RecommendationAction;
  @Column({ name: 'dti_after_loan', type: 'text', nullable: true }) dtiAfterLoan!: string | null;
  @Column() override!: boolean;
  @Column({ name: 'override_level', type: 'text' }) overrideLevel!: OverrideLevel;
  @Column({ name: 'override_reason', type: 'text', nullable: true }) overrideReason!: OverrideReason | null;
  @Column({ name: 'decline_reason', type: 'text', nullable: true }) declineReason!: CreditDeclineReason | null;
  @Column({ type: 'text' }) rationale!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

export type ApprovalAction = 'APPROVE' | 'DECLINE' | 'RETURN';

/** Append-only approver decision. */
@Entity('approval_decision')
export class ApprovalDecision extends TermsColumns {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  @Column({ name: 'recommendation_id', type: 'uuid' }) recommendationId!: string;
  @Column({ name: 'approver_id', type: 'uuid' }) approverId!: string;
  @Column({ type: 'text' }) action!: ApprovalAction;
  @Column({ name: 'decline_reason', type: 'text', nullable: true }) declineReason!: CreditDeclineReason | null;
  @Column({ type: 'text', nullable: true }) note!: string | null;
  @Column({ name: 'override_acknowledged' }) overrideAcknowledged!: boolean;
  @Column({ name: 'second_approval_of_override' }) secondApprovalOfOverride!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
