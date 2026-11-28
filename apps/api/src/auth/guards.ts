import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Role } from '@whitebank/core';
import { isUUID } from 'class-validator';
import { Repository } from 'typeorm';
import { IS_PUBLIC } from '../common/public.decorator';
import { ROLES } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { RequestWithUser } from './current-user';

function isPublic(reflector: Reflector, ctx: ExecutionContext): boolean {
  return reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]) === true;
}

/** Global guard 1: valid bearer token + active user reloaded from the DB (ADR 0003 R2, R3). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectRepository(StaffUser) private readonly users: Repository<StaffUser>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (isPublic(this.reflector, ctx)) return true;
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const header = req.headers['authorization'];
    const match = typeof header === 'string' ? /^Bearer (\S+)$/.exec(header) : null;
    if (!match) throw new UnauthorizedException('Sign in to continue.');
    const invalid = () => new UnauthorizedException('Your session is invalid or has expired. Sign in again.');
    let sub: unknown;
    try {
      ({ sub } = await this.jwt.verifyAsync<{ sub?: unknown }>(match[1]));
    } catch {
      throw invalid();
    }
    // Never query with an unchecked claim: a missing sub would otherwise match any row.
    if (typeof sub !== 'string' || !isUUID(sub)) throw invalid();
    const user = await this.users.findOneBy({ id: sub });
    if (!user || !user.isActive) throw invalid();
    req.user = user;
    return true;
  }
}

/** Global guard 2: deny by default; checks the stored role against @Roles (ADR 0003 R1, R5). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (isPublic(this.reflector, ctx)) return true;
    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]) ?? [];
    const user = ctx.switchToHttp().getRequest<RequestWithUser>().user;
    if (!user || !allowed.includes(user.role)) {
      throw new ForbiddenException(`Your role (${user?.role ?? 'UNKNOWN'}) is not permitted to perform this action.`);
    }
    return true;
  }
}
