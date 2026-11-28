import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Grade, Role } from '@whitebank/core';
import { StaffUser } from '../database/entities';

export class LoginDto {
  @IsString() @IsNotEmpty() @MaxLength(100) username!: string;
  @IsString() @IsNotEmpty() @MaxLength(200) password!: string;
}

export interface UserView {
  id: string; username: string; displayName: string; role: Role;
  authorityLimitCentavos: string | null; approvableGrades: Grade[] | null;
}

export function toUserView(u: StaffUser): UserView {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    authorityLimitCentavos: u.authorityLimitCentavos === null ? null : u.authorityLimitCentavos.toString(),
    approvableGrades: u.approvableGrades,
  };
}
