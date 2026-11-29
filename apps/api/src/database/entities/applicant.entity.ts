import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { bigintTransformer } from '../transformers';

export type BureauFile = 'FULL' | 'THIN' | 'NONE';

@Entity('applicant')
export class Applicant {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'full_name' }) fullName!: string;
  @Column({ name: 'date_of_birth', type: 'date' }) dateOfBirth!: string;
  @Column() employer!: string;
  /** Never serialized; responses expose only the masked form. */
  @Column({ name: 'government_id', select: false }) governmentId!: string;
  @Column({ name: 'government_id_last4', length: 4 }) governmentIdLast4!: string;
  @Column({ name: 'declared_income_centavos', type: 'bigint', transformer: bigintTransformer })
  declaredIncomeCentavos!: bigint;
  @Column({ name: 'verified_income_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer })
  verifiedIncomeCentavos!: bigint | null;
  @Column({ name: 'obligations_centavos', type: 'bigint', transformer: bigintTransformer })
  obligationsCentavos!: bigint;
  /** Synthetic input for the SIMULATED statement analysis only. */
  @Column({ name: 'statement_income_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer })
  statementIncomeCentavos!: bigint | null;
  /** Synthetic, masked payout destination for the SIMULATED disbursement. */
  @Column({ name: 'disbursement_account', type: 'text', nullable: true }) disbursementAccount!: string | null;
  @Column({ name: 'customer_since', type: 'date', nullable: true }) customerSince!: string | null;
  @Column({ name: 'bureau_file', type: 'text' }) bureauFile!: BureauFile;
  @Column({ name: 'sanctions_flag', default: false }) sanctionsFlag!: boolean;
  @Column({ name: 'existing_default', default: false }) existingDefault!: boolean;
}
