import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
  DecisionInputJson, DecisionMetrics, Grade, IndicativeTermsJson, Outcome, ReasonCode, RuleResult,
} from '@whitebank/core';

/** Immutable automated decision, one per application (ADR 0004). */
@Entity('decision_record')
export class DecisionRecord {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'application_id', type: 'uuid', unique: true }) applicationId!: string;
  @Column({ type: 'text' }) outcome!: Outcome;
  @Column({ type: 'int', nullable: true }) score!: number | null;
  @Column({ type: 'text', nullable: true }) grade!: Grade | null;
  @Column({ type: 'text', nullable: true }) pd!: string | null;
  @Column({ type: 'jsonb' }) metrics!: DecisionMetrics;
  @Column({ name: 'rule_set_version' }) ruleSetVersion!: string;
  @Column({ name: 'scorecard_version' }) scorecardVersion!: string;
  @Column({ type: 'jsonb' }) inputs!: DecisionInputJson;
  @Column({ name: 'rule_results', type: 'jsonb' }) ruleResults!: RuleResult[];
  @Column({ name: 'referral_triggers', type: 'jsonb' }) referralTriggers!: ReasonCode[];
  @Column({ name: 'reason_codes', type: 'text', array: true }) reasonCodes!: ReasonCode[];
  @Column({ type: 'jsonb', nullable: true }) terms!: IndicativeTermsJson | null;
  @Column({ name: 'decided_at', type: 'timestamptz' }) decidedAt!: Date;
}
