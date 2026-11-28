import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn, VersionColumn } from 'typeorm';
import type { ApplicationStatus } from '@whitebank/core';
import { bigintTransformer } from '../transformers';

@Entity('loan_application')
export class LoanApplication {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) reference!: string;
  @Column({ name: 'applicant_id', type: 'uuid' }) applicantId!: string;
  @Column({ name: 'product_code' }) productCode!: string;
  @Column({ name: 'product_config_version' }) productConfigVersion!: string;
  @Column({ name: 'amount_centavos', type: 'bigint', transformer: bigintTransformer }) amountCentavos!: bigint;
  @Column({ name: 'tenor_months', type: 'int' }) tenorMonths!: number;
  @Column({ type: 'text' }) status!: ApplicationStatus;
  @Column({ name: 'consent_credit_check' }) consentCreditCheck!: boolean;
  @Column({ name: 'consent_data_processing' }) consentDataProcessing!: boolean;
  @Column({ name: 'consent_terms' }) consentTerms!: boolean;
  @Column({ name: 'terms_version' }) termsVersion!: string;
  @Column({ name: 'consent_captured_at', type: 'timestamptz' }) consentCapturedAt!: Date;
  @Column({ type: 'text' }) channel!: 'BACKOFFICE';
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @VersionColumn() version!: number;
}
