import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { StaffUser } from '../database/entities';

export type RequestWithUser = { user?: StaffUser; headers: Record<string, string | string[] | undefined> };

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): StaffUser => {
  return ctx.switchToHttp().getRequest<RequestWithUser>().user!;
});
