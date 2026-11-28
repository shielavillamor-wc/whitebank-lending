import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { AML_SCREENING, CREDIT_BUREAU, ProviderUnavailableError } from '@whitebank/contracts';
import type { AmlScreeningPort, CreditBureauPort } from '@whitebank/contracts';
import {
  AmlInput, ApplicationStatus, BureauInput, CURRENT_RULE_SET_VERSION, decide, DecisionInput, DecisionResult, Outcome,
  ruleSet, RuleSet, serializeDecisionInput, termsToJson,
} from '@whitebank/core';
import type { Clock } from '@whitebank/core';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { CLOCK } from '../common/clock';
import { Applicant, CaseActivity, DecisionRecord, LoanApplication, LoanProduct } from '../database/entities';
import { withDeadline } from '../common/with-deadline';

/** The pure engine behind a token, so tests can make the decision step fail (design D5a). */
export const DECISION_ENGINE = Symbol('DECISION_ENGINE');
export type DecisionEngine = (input: DecisionInput, rs: RuleSet) => DecisionResult;
export const decisionEngineProvider = { provide: DECISION_ENGINE, useValue: decide as DecisionEngine };

const STATUS_FOR: Record<Outcome, ApplicationStatus> = {
  APPROVE: ApplicationStatus.APPROVED,
  REFER: ApplicationStatus.REFERRED,
  DECLINE: ApplicationStatus.DECLINED,
};

export const SYSTEM_ROLE = 'SYSTEM';

export interface DecideOptions {
  /** Set when an officer triggers the decision through the retry endpoint. */
  requestedBy?: string;
}

const isUniqueViolation = (e: unknown) =>
  e instanceof QueryFailedError && (e.driverError as { code?: string } | undefined)?.code === '23505';

@Injectable()
export class DecisionService {
  private readonly logger = new Logger('DecisionService');

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @Inject(CREDIT_BUREAU) private readonly bureau: CreditBureauPort,
    @Inject(AML_SCREENING) private readonly aml: AmlScreeningPort,
    @Inject(DECISION_ENGINE) private readonly engine: DecisionEngine,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly config: ConfigService,
  ) {}

  /**
   * Decides a SUBMITTED application (design D6). Idempotent: an application that already has a
   * decision returns it unchanged, and concurrent attempts produce exactly one record.
   */
  async decideApplication(applicationId: string, opts: DecideOptions = {}): Promise<DecisionRecord> {
    const existing = await this.ds.getRepository(DecisionRecord).findOneBy({ applicationId });
    if (existing) return existing;

    const app = await this.ds.getRepository(LoanApplication).findOneBy({ id: applicationId });
    if (!app) throw new NotFoundException(`Application ${applicationId} not found`);
    if (app.status !== ApplicationStatus.SUBMITTED) {
      throw new ConflictException(`Application ${app.reference} is ${app.status} and has no automated decision to return.`);
    }

    const input = await this.buildInput(app);
    const rs = ruleSet(CURRENT_RULE_SET_VERSION);
    const result = this.engine(input, rs);

    try {
      return await this.ds.transaction((m) => this.persist(m, app, input, result, opts));
    } catch (e) {
      if (!isUniqueViolation(e) && !(e instanceof LostRace)) throw e;
      // Another request decided it first; return the one stored record.
      const winner = await this.ds.getRepository(DecisionRecord).findOneBy({ applicationId });
      if (!winner) throw new ConflictException('This application changed while it was being decided. Try again.');
      return winner;
    }
  }

  private async buildInput(app: LoanApplication): Promise<DecisionInput> {
    const applicant = await this.ds
      .getRepository(Applicant)
      .createQueryBuilder('a')
      .addSelect('a.governmentId')
      .where('a.id = :id', { id: app.applicantId })
      .getOneOrFail();
    const product = await this.ds.getRepository(LoanProduct).findOneByOrFail({ code: app.productCode });
    if (product.configVersion !== app.productConfigVersion) {
      throw new ConflictException(
        `Application ${app.reference} is pinned to product ${app.productCode} ${app.productConfigVersion}, which is no longer available, so it cannot be decided automatically.`,
      );
    }

    // Gather in parallel, outside any transaction, each with its own deadline (design D5).
    const timeout = this.config.getOrThrow<number>('PROVIDER_TIMEOUT_MS');
    const [bureau, aml] = await Promise.allSettled([
      withDeadline(
        this.bureau.getReport({
          applicantId: applicant.id, fullName: applicant.fullName, dateOfBirth: applicant.dateOfBirth, governmentId: applicant.governmentId,
        }),
        timeout,
        this.bureau.provider,
      ),
      withDeadline(this.aml.screen({ fullName: applicant.fullName, dateOfBirth: applicant.dateOfBirth }), timeout, this.aml.provider),
    ]);

    return {
      decisionDate: this.clock.today(),
      amountCentavos: app.amountCentavos,
      tenorMonths: app.tenorMonths,
      applicant: {
        id: applicant.id,
        fullName: applicant.fullName,
        dateOfBirth: applicant.dateOfBirth,
        employer: applicant.employer,
        declaredIncomeCentavos: applicant.declaredIncomeCentavos,
        verifiedIncomeCentavos: applicant.verifiedIncomeCentavos,
        obligationsCentavos: applicant.obligationsCentavos,
        customerSince: applicant.customerSince,
      },
      product: {
        code: product.code,
        configVersion: product.configVersion,
        autoApprovalLimitCentavos: product.autoApprovalLimitCentavos,
        rateByGrade: { ...product.rateByGrade },
      },
      bureau:
        bureau.status === 'fulfilled'
          ? { available: true, ...bureau.value }
          : this.unavailable(this.bureau, bureau.reason),
      aml: aml.status === 'fulfilled' ? { available: true, ...aml.value } : this.unavailable(this.aml, aml.reason),
    };
  }

  /** Any provider failure fails safe: unknown errors count as an outage (spec "Fail-safe on provider failure"). */
  private unavailable(port: CreditBureauPort | AmlScreeningPort, reason: unknown): BureauInput & AmlInput & { available: false } {
    if (!(reason instanceof ProviderUnavailableError)) {
      this.logger.warn(`${port.provider} failed unexpectedly; treating as OUTAGE: ${reason instanceof Error ? reason.message : String(reason)}`);
    }
    return {
      available: false,
      provider: port.provider,
      simulated: port.simulated,
      reason: reason instanceof ProviderUnavailableError ? reason.reason : 'OUTAGE',
    };
  }

  private async persist(
    m: EntityManager, app: LoanApplication, input: DecisionInput, result: DecisionResult, opts: DecideOptions,
  ): Promise<DecisionRecord> {
    const record = await m.save(
      m.create(DecisionRecord, {
        applicationId: app.id,
        outcome: result.outcome,
        score: result.score,
        grade: result.grade,
        pd: result.pd,
        metrics: result.metrics,
        ruleSetVersion: result.ruleSetVersion,
        scorecardVersion: result.scorecardVersion,
        inputs: serializeDecisionInput(input),
        ruleResults: result.ruleResults,
        referralTriggers: result.referralTriggers,
        reasonCodes: result.reasonCodes,
        terms: termsToJson(result.terms),
        decidedAt: new Date(),
      }),
    );

    const toStatus = STATUS_FOR[result.outcome];
    const update = await m
      .createQueryBuilder()
      .update(LoanApplication)
      .set({ status: toStatus, version: () => 'version + 1' })
      .where('id = :id AND status = :from', { id: app.id, from: ApplicationStatus.SUBMITTED })
      .execute();
    if (update.affected !== 1) throw new LostRace();

    await m.save(m.create(CaseActivity, {
      applicationId: app.id,
      actorId: null,
      actorRole: SYSTEM_ROLE,
      action: 'DECISION_RECORDED',
      fromStatus: ApplicationStatus.SUBMITTED,
      toStatus,
      detail: {
        decisionRecordId: record.id,
        outcome: result.outcome,
        score: result.score,
        grade: result.grade,
        reasonCodes: result.reasonCodes,
        ruleSetVersion: result.ruleSetVersion,
        scorecardVersion: result.scorecardVersion,
        ...(opts.requestedBy ? { requestedBy: opts.requestedBy, trigger: 'RETRY' } : {}),
      },
    }));
    return record;
  }
}

/** The application left SUBMITTED while we were deciding; the transaction rolls back. */
class LostRace extends Error {}
