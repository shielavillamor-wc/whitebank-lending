import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Grade, Role } from '@whitebank/core';
import { bigintTransformer } from '../transformers';

@Entity('staff_user')
export class StaffUser {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) username!: string;
  @Column({ name: 'display_name' }) displayName!: string;
  @Column({ type: 'text' }) role!: Role;
  @Column({ name: 'password_hash', select: false }) passwordHash!: string;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @Column({ name: 'authority_limit_centavos', type: 'bigint', nullable: true, transformer: bigintTransformer })
  authorityLimitCentavos!: bigint | null;
  @Column({ name: 'approvable_grades', type: 'text', array: true, nullable: true })
  approvableGrades!: Grade[] | null;
}
