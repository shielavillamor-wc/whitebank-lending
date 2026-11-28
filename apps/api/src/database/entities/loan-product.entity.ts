import { Column, Entity, PrimaryColumn } from 'typeorm';
import { Grade } from '@whitebank/core';
import { bigintTransformer } from '../transformers';

@Entity('loan_product')
export class LoanProduct {
  @PrimaryColumn() code!: string;
  @Column() name!: string;
  @Column({ name: 'min_amount_centavos', type: 'bigint', transformer: bigintTransformer }) minAmountCentavos!: bigint;
  @Column({ name: 'max_amount_centavos', type: 'bigint', transformer: bigintTransformer }) maxAmountCentavos!: bigint;
  @Column({ name: 'min_tenor_months', type: 'int' }) minTenorMonths!: number;
  @Column({ name: 'max_tenor_months', type: 'int' }) maxTenorMonths!: number;
  @Column({ name: 'auto_approval_limit_centavos', type: 'bigint', transformer: bigintTransformer })
  autoApprovalLimitCentavos!: bigint;
  /** Monthly add-on rate (%) per grade as decimal strings, returned verbatim (ADR 0002 R3). */
  @Column({ name: 'rate_by_grade', type: 'jsonb' }) rateByGrade!: Record<Grade, string>;
  @Column({ name: 'config_version' }) configVersion!: string;
}
