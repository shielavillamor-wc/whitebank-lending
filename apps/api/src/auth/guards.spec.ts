import { Controller, ExecutionContext, ForbiddenException, Get } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@whitebank/core';
import { Public } from '../common/public.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from './guards';

@Controller()
@Roles(Role.APPROVER)
class ClassLevel {
  @Get() inherited() {}
  @Roles(Role.LOAN_OFFICER) @Get() overridden() {}
  @Public() @Get() open() {}
}

@Controller()
class NoMetadata {
  @Get() bare() {}
}

function ctx(cls: new () => object, handler: string, role?: Role): ExecutionContext {
  return {
    getClass: () => cls,
    getHandler: () => (cls.prototype as Record<string, unknown>)[handler],
    switchToHttp: () => ({ getRequest: () => ({ user: role ? { role } : undefined }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard (ADR 0003)', () => {
  const guard = new RolesGuard(new Reflector());

  it('applies class-level roles to handlers without their own', () => {
    expect(guard.canActivate(ctx(ClassLevel, 'inherited', Role.APPROVER))).toBe(true);
    expect(() => guard.canActivate(ctx(ClassLevel, 'inherited', Role.LOAN_OFFICER))).toThrow(ForbiddenException);
  });

  it('lets handler-level roles override class-level roles', () => {
    expect(guard.canActivate(ctx(ClassLevel, 'overridden', Role.LOAN_OFFICER))).toBe(true);
    expect(() => guard.canActivate(ctx(ClassLevel, 'overridden', Role.APPROVER))).toThrow(ForbiddenException);
  });

  it('lets @Public() bypass role checks', () => {
    expect(guard.canActivate(ctx(ClassLevel, 'open'))).toBe(true);
  });

  it('denies every role when no roles are declared', () => {
    for (const role of Object.values(Role)) {
      expect(() => guard.canActivate(ctx(NoMetadata, 'bare', role))).toThrow(
        `Your role (${role}) is not permitted to perform this action.`,
      );
    }
  });
});
