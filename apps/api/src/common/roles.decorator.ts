import { SetMetadata } from '@nestjs/common';
import { Role } from '@whitebank/core';
export const ROLES = 'roles';
/** Declares which roles may call a route. Routes without it are denied (ADR 0003 R1). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
