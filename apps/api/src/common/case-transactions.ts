import {
  ConflictException, ForbiddenException, Global, Injectable, Module, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { ApplicationStatus, Role } from '@whitebank/core';
import { DataSource, EntityManager } from 'typeorm';
import { CaseActivity, LoanApplication, StaffUser } from '../database/entities';

export interface Activity {
  actorId: string | null;
  actorRole: string;
  action: string;
  detail: Record<string, unknown>;
}

const list = <T>(v: T | readonly T[]): readonly T[] => (Array.isArray(v) ? (v as readonly T[]) : [v as T]);

/**
 * The case transaction pattern shared by every state-changing case action (design D1): lock the
 * application row, re-read the acting user, check the status, then update the status with a
 * conditional second guard and write the activity entry, all in one transaction (ADR 0003 R4).
 */
@Injectable()
export class CaseTransactions {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  locked<T>(applicationId: string, work: (m: EntityManager, app: LoanApplication) => Promise<T>): Promise<T> {
    return this.ds.transaction(async (m) => {
      const app = await m
        .getRepository(LoanApplication)
        .createQueryBuilder('a')
        .setLock('pessimistic_write')
        .where('a.id = :id', { id: applicationId })
        .getOne();
      if (!app) throw new NotFoundException(`Application ${applicationId} not found`);
      return work(m, app);
    });
  }

  /**
   * The acting user as stored now, read inside the locked transaction. A role change or
   * deactivation that lands while the request waits on the lock still stops it (ADR 0003 R2–R4).
   */
  async actingUser(m: EntityManager, user: StaffUser, roles: Role | readonly Role[]): Promise<StaffUser> {
    const current = await m.getRepository(StaffUser).findOneBy({ id: user.id });
    if (!current || !current.isActive) throw new UnauthorizedException('Your session is invalid or has expired. Sign in again.');
    if (!list(roles).includes(current.role)) throw new ForbiddenException(`Your role (${current.role}) is not permitted to perform this action.`);
    return current;
  }

  requireStatus(app: LoanApplication, expected: ApplicationStatus | readonly ApplicationStatus[], what: string): void {
    const allowed = list(expected);
    if (!allowed.includes(app.status)) {
      const text = allowed.length === 1 ? allowed[0] : `${allowed.slice(0, -1).join(', ')} or ${allowed[allowed.length - 1]}`;
      throw new ConflictException(`Application ${app.reference} is ${app.status}; ${what} is only possible when it is ${text}.`);
    }
  }

  /** Conditional status update (second guard behind the lock), version bump and activity entry. */
  async transition(m: EntityManager, app: LoanApplication, to: ApplicationStatus, activity: Activity): Promise<void> {
    const res = await m
      .createQueryBuilder()
      .update(LoanApplication)
      .set({ status: to, version: () => 'version + 1' })
      .where('id = :id AND status = :from', { id: app.id, from: app.status })
      .execute();
    if (res.affected !== 1) throw new ConflictException(`Application ${app.reference} changed while this action ran. Reload and try again.`);
    await this.log(m, app.id, activity, app.status, to);
    app.status = to;
  }

  async log(m: EntityManager, applicationId: string, a: Activity, from: string | null, to: string | null): Promise<void> {
    await m.save(
      m.create(CaseActivity, { applicationId, actorId: a.actorId, actorRole: a.actorRole, action: a.action, fromStatus: from, toStatus: to, detail: a.detail }),
    );
  }

  async assertApplication(id: string): Promise<LoanApplication> {
    const app = await this.ds.getRepository(LoanApplication).findOneBy({ id });
    if (!app) throw new NotFoundException(`Application ${id} not found`);
    return app;
  }
}

@Global()
@Module({ providers: [CaseTransactions], exports: [CaseTransactions] })
export class CaseTransactionsModule {}
