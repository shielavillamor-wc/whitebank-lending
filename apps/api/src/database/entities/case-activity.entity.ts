import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Append-only: the database rejects UPDATE and DELETE (ADR 0004 R3). */
@Entity('case_activity')
export class CaseActivity {
  @PrimaryGeneratedColumn({ type: 'bigint' }) id!: string;
  @Column({ name: 'application_id', type: 'uuid' }) applicationId!: string;
  /** Null when the system acted (decision engine, simulators). */
  @Column({ name: 'actor_id', type: 'uuid', nullable: true }) actorId!: string | null;
  /** Staff role, or 'SYSTEM' for automated steps. */
  @Column({ name: 'actor_role', type: 'text' }) actorRole!: string;
  @Column() action!: string;
  @Column({ name: 'from_status', type: 'text', nullable: true }) fromStatus!: string | null;
  @Column({ name: 'to_status', type: 'text', nullable: true }) toStatus!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'" }) detail!: Record<string, unknown>;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
