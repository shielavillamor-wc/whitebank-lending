import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { ProviderUnavailableError, STATEMENT_ANALYSIS } from '@whitebank/contracts';
import type { StatementAnalysisPort } from '@whitebank/contracts';
import {
  addDays, ApplicationStatus, authorityText, Role, checkAuthority, classifyOverride, dtiAfterLoan, formatPeso, parseCentavos,
  priceTerms, PricedTerms,
} from '@whitebank/core';
import type { Clock } from '@whitebank/core';
import { DataSource, EntityManager } from 'typeorm';
import { CLOCK } from '../common/clock';
import { FieldError, ValidationFailedException } from '../common/problem-details';
import { withDeadline } from '../common/with-deadline';
import {
  Applicant, ApprovalDecision, CaseActivity, DecisionRecord, InfoRequest, LoanApplication, LoanProduct, Recommendation,
  StaffUser, StoredAnalysis,
} from '../database/entities';
import { ApprovalDecisionDto, CreateInfoRequestDto, RecommendationDto } from './dto';
import { approvalView, infoRequestView, recommendationView } from './views';

export const BORROWER_ROLE = 'BORROWER';
const SYSTEM_ROLE = 'SYSTEM';

interface Activity {
  actorId: string | null;
  actorRole: string;
  action: string;
  detail: Record<string, unknown>;
}

const termsJson = (t: PricedTerms & { amountCentavos: bigint; tenorMonths: number }) => ({
  amountCentavos: t.amountCentavos.toString(),
  tenorMonths: t.tenorMonths,
  monthlyRatePct: t.monthlyRatePct,
  interestCentavos: t.interestCentavos.toString(),
  totalRepayableCentavos: t.totalRepayableCentavos.toString(),
});

/**
 * Referral review and approval (design D1–D7). Every transition locks the application row
 * (SELECT … FOR UPDATE) and makes all rule checks inside that transaction (ADR 0003 R4).
 */
@Injectable()
export class ReviewService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @Inject(STATEMENT_ANALYSIS) private readonly statements: StatementAnalysisPort,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly config: ConfigService,
  ) {}

  // ---------- shared transaction helpers (design D1) ----------

  private locked<T>(applicationId: string, work: (m: EntityManager, app: LoanApplication) => Promise<T>): Promise<T> {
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
  private async actingUser(m: EntityManager, user: StaffUser, role: Role): Promise<StaffUser> {
    const current = await m.getRepository(StaffUser).findOneBy({ id: user.id });
    if (!current || !current.isActive) throw new UnauthorizedException('Your session is invalid or has expired. Sign in again.');
    if (current.role !== role) throw new ForbiddenException(`Your role (${current.role}) is not permitted to perform this action.`);
    return current;
  }

  private requireStatus(app: LoanApplication, expected: ApplicationStatus, what: string): void {
    if (app.status !== expected) {
      throw new ConflictException(`Application ${app.reference} is ${app.status}; ${what} is only possible when it is ${expected}.`);
    }
  }

  /** Conditional status update (second guard behind the lock), version bump and activity entry. */
  private async transition(m: EntityManager, app: LoanApplication, to: ApplicationStatus, activity: Activity): Promise<void> {
    const res = await m
      .createQueryBuilder()
      .update(LoanApplication)
      .set({ status: to, version: () => 'version + 1' })
      .where('id = :id AND status = :from', { id: app.id, from: app.status })
      .execute();
    if (res.affected !== 1) throw new ConflictException(`Application ${app.reference} changed while this action ran. Reload and try again.`);
    await this.log(m, app.id, { ...activity }, app.status, to);
  }

  private async log(m: EntityManager, applicationId: string, a: Activity, from: string | null, to: string | null) {
    await m.save(
      m.create(CaseActivity, { applicationId, actorId: a.actorId, actorRole: a.actorRole, action: a.action, fromStatus: from, toStatus: to, detail: a.detail }),
    );
  }

  private async assertApplication(id: string): Promise<LoanApplication> {
    const app = await this.ds.getRepository(LoanApplication).findOneBy({ id });
    if (!app) throw new NotFoundException(`Application ${id} not found`);
    return app;
  }

  // ---------- information request ----------

  async requestInfo(applicationId: string, dto: CreateInfoRequestDto, user: StaffUser) {
    return this.locked(applicationId, async (m, app) => {
      const officer = await this.actingUser(m, user, Role.LOAN_OFFICER);
      this.requireStatus(app, ApplicationStatus.REFERRED, 'requesting information');
      const request = await m.save(
        m.create(InfoRequest, {
          applicationId: app.id,
          items: [...new Set(dto.items)],
          message: dto.message?.trim() || null,
          dueDate: addDays(this.clock.today(), dto.dueInDays),
          status: 'OPEN',
          requestedBy: officer.id,
          fulfilledAt: null,
          analysis: null,
        }),
      );
      await this.transition(m, app, ApplicationStatus.INFO_REQUESTED, {
        actorId: officer.id,
        actorRole: officer.role,
        action: 'INFO_REQUESTED',
        detail: { infoRequestId: request.id, items: request.items, dueDate: request.dueDate },
      });
      return { ...infoRequestView(request), applicationStatus: ApplicationStatus.INFO_REQUESTED };
    });
  }

  // ---------- simulated borrower upload (design D4) ----------

  async simulateUpload(applicationId: string, requestId: string, user: StaffUser) {
    if (!this.config.get<boolean>('SIMULATOR_CONTROLS_ENABLED')) throw new NotFoundException('Simulator controls are not available.');
    const app = await this.assertApplication(applicationId);
    const pending = await this.ds.getRepository(InfoRequest).findOneBy({ id: requestId, applicationId });
    if (!pending) throw new NotFoundException(`Information request ${requestId} not found for application ${app.reference}`);
    this.requireOpen(pending, app);
    this.requireStatus(app, ApplicationStatus.INFO_REQUESTED, 'a borrower upload');

    // Call the provider outside the transaction, with its own deadline.
    const applicant = await this.ds.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });
    const analysis = await this.analyse(applicant);

    return this.locked(applicationId, async (m, locked) => {
      const officer = await this.actingUser(m, user, Role.LOAN_OFFICER);
      const request = await m.getRepository(InfoRequest).findOneByOrFail({ id: requestId, applicationId });
      this.requireOpen(request, locked);
      this.requireStatus(locked, ApplicationStatus.INFO_REQUESTED, 'a borrower upload');

      const current = await m.getRepository(Applicant).findOneByOrFail({ id: locked.applicantId });
      const previous = current.verifiedIncomeCentavos;
      const verified = analysis.available ? parseCentavos(analysis.averageSalaryCreditCentavos) : previous;
      if (analysis.available) await m.update(Applicant, { id: current.id }, { verifiedIncomeCentavos: verified });

      request.status = 'FULFILLED';
      request.fulfilledAt = new Date();
      request.analysis = analysis;
      await m.save(request);

      await this.transition(m, locked, ApplicationStatus.REFERRED, {
        actorId: null,
        actorRole: BORROWER_ROLE,
        action: 'BORROWER_DOCUMENTS_UPLOADED',
        detail: { infoRequestId: request.id, items: request.items, simulated: true, simulatedBy: officer.id },
      });
      await this.log(
        m,
        locked.id,
        {
          actorId: null,
          actorRole: SYSTEM_ROLE,
          action: 'STATEMENT_ANALYSED',
          detail: {
            infoRequestId: request.id,
            analysis,
            previousVerifiedIncomeCentavos: previous === null ? null : previous.toString(),
            verifiedIncomeCentavos: verified === null ? null : verified.toString(),
          },
        },
        null,
        null,
      );
      return { ...infoRequestView(request), applicationStatus: ApplicationStatus.REFERRED };
    });
  }

  private requireOpen(request: InfoRequest, app: LoanApplication) {
    if (request.status !== 'OPEN') {
      throw new ConflictException(`Information request ${request.id} for ${app.reference} is already ${request.status}.`);
    }
  }

  private async analyse(applicant: Applicant): Promise<StoredAnalysis> {
    try {
      const r = await withDeadline(
        this.statements.analyse({ applicantId: applicant.id, fullName: applicant.fullName }),
        this.config.getOrThrow<number>('PROVIDER_TIMEOUT_MS'),
        this.statements.provider,
      );
      return { available: true, ...r };
    } catch (e) {
      return {
        available: false,
        provider: this.statements.provider,
        simulated: this.statements.simulated,
        reason: e instanceof ProviderUnavailableError ? e.reason : 'OUTAGE',
      };
    }
  }

  // ---------- recommendation (design D2, D3) ----------

  async recommend(applicationId: string, dto: RecommendationDto, user: StaffUser) {
    return this.locked(applicationId, async (m, app) => {
      const officer = await this.actingUser(m, user, Role.LOAN_OFFICER);
      this.requireStatus(app, ApplicationStatus.REFERRED, 'a recommendation');
      const product = await m.getRepository(LoanProduct).findOneByOrFail({ code: app.productCode });
      if (product.configVersion !== app.productConfigVersion) {
        throw new ConflictException(`Application ${app.reference} is pinned to product ${app.productCode} ${app.productConfigVersion}, which is no longer available.`);
      }

      const errors: FieldError[] = [];
      const counter = dto.action === 'COUNTER_OFFER';
      if (counter) {
        if (dto.amountCentavos === undefined) errors.push({ field: 'amountCentavos', message: 'Enter the counter-offer amount.' });
        if (dto.tenorMonths === undefined) errors.push({ field: 'tenorMonths', message: 'Enter the counter-offer tenor.' });
      } else {
        if (dto.amountCentavos !== undefined) errors.push({ field: 'amountCentavos', message: 'Only a counter-offer takes an amount.' });
        if (dto.tenorMonths !== undefined) errors.push({ field: 'tenorMonths', message: 'Only a counter-offer takes a tenor.' });
      }
      if (dto.action === 'DECLINE' && !dto.declineReason) errors.push({ field: 'declineReason', message: 'Pick a decline reason.' });
      if (dto.action !== 'DECLINE' && dto.declineReason) errors.push({ field: 'declineReason', message: 'Only a decline takes a decline reason.' });

      const requested = { amountCentavos: app.amountCentavos, tenorMonths: app.tenorMonths };
      const terms =
        dto.action === 'APPROVE'
          ? requested
          : counter && dto.amountCentavos !== undefined && dto.tenorMonths !== undefined
            ? { amountCentavos: parseCentavos(dto.amountCentavos), tenorMonths: dto.tenorMonths }
            : null;
      if (counter && terms) {
        if (terms.amountCentavos < product.minAmountCentavos || terms.amountCentavos > product.maxAmountCentavos) {
          errors.push({
            field: 'amountCentavos',
            message: `Amount must be between ${formatPeso(product.minAmountCentavos)} and ${formatPeso(product.maxAmountCentavos)}.`,
          });
        }
        if (terms.tenorMonths < product.minTenorMonths || terms.tenorMonths > product.maxTenorMonths) {
          errors.push({ field: 'tenorMonths', message: `Tenor must be ${product.minTenorMonths} to ${product.maxTenorMonths} months.` });
        }
      }

      const override = errors.length === 0 ? classifyOverride(requested, dto.action, terms) : null;
      if (override) {
        if (dto.action === 'DECLINE' && dto.overrideReason) {
          errors.push({ field: 'overrideReason', message: 'A decline is justified by its decline reason; do not send an override reason.' });
        } else if (dto.action !== 'DECLINE' && override.override && !dto.overrideReason) {
          errors.push({ field: 'overrideReason', message: 'This recommendation differs from the requested terms; pick an override reason.' });
        } else if (!override.override && dto.overrideReason) {
          errors.push({ field: 'overrideReason', message: 'These are the requested terms, so there is no override to justify.' });
        }
      }
      if (errors.length) throw new ValidationFailedException(errors);

      let priced: (PricedTerms & { amountCentavos: bigint; tenorMonths: number }) | null = null;
      let dti: string | null = null;
      if (dto.action !== 'DECLINE') {
        const decision = await m.getRepository(DecisionRecord).findOneByOrFail({ applicationId: app.id });
        if (decision.grade === null) {
          throw new ConflictException(
            'This application has no credit grade because it was not scored; it can only be recommended for decline.',
          );
        }
        priced = { ...terms!, ...priceTerms(terms!.amountCentavos, terms!.tenorMonths, product.rateByGrade, decision.grade) };
        const applicant = await m.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });
        dti = dtiAfterLoan(
          applicant.obligationsCentavos,
          applicant.verifiedIncomeCentavos ?? applicant.declaredIncomeCentavos,
          priced.totalRepayableCentavos,
          priced.tenorMonths,
        );
      }

      const rec = await m.save(
        m.create(Recommendation, {
          applicationId: app.id,
          officerId: officer.id,
          action: dto.action,
          amountCentavos: priced?.amountCentavos ?? null,
          tenorMonths: priced?.tenorMonths ?? null,
          monthlyRatePct: priced?.monthlyRatePct ?? null,
          interestCentavos: priced?.interestCentavos ?? null,
          totalRepayableCentavos: priced?.totalRepayableCentavos ?? null,
          dtiAfterLoan: dti,
          override: override!.override,
          overrideLevel: override!.level,
          overrideReason: dto.action === 'DECLINE' ? null : (dto.overrideReason ?? null),
          declineReason: dto.declineReason ?? null,
          rationale: dto.rationale.trim(),
        }),
      );
      await this.transition(m, app, ApplicationStatus.PENDING_APPROVAL, {
        actorId: officer.id,
        actorRole: officer.role,
        action: 'RECOMMENDATION_SUBMITTED',
        detail: {
          recommendationId: rec.id,
          action: rec.action,
          ...(priced ? termsJson(priced) : {}),
          dtiAfterLoan: dti,
          override: rec.override,
          overrideLevel: rec.overrideLevel,
          overrideReason: rec.overrideReason,
          declineReason: rec.declineReason,
        },
      });
      return { ...recommendationView(rec), applicationStatus: ApplicationStatus.PENDING_APPROVAL };
    });
  }

  // ---------- approver decision (design D6) ----------

  async decide(applicationId: string, dto: ApprovalDecisionDto, user: StaffUser) {
    return this.locked(applicationId, async (m, app) => {
      // The acting user's role, status and authority as stored now, read under the lock (ADR 0003 R4).
      const approver = await this.actingUser(m, user, Role.APPROVER);
      this.requireStatus(app, ApplicationStatus.PENDING_APPROVAL, 'an approver decision');

      const errors: FieldError[] = [];
      if (dto.action === 'DECLINE' && !dto.declineReason) errors.push({ field: 'declineReason', message: 'Pick a decline reason.' });
      if (dto.action !== 'DECLINE' && dto.declineReason) errors.push({ field: 'declineReason', message: 'Only a decline takes a decline reason.' });
      if (dto.action === 'RETURN' && !dto.note?.trim()) errors.push({ field: 'note', message: 'Write a note for the officer.' });
      if (errors.length) throw new ValidationFailedException(errors);

      const rec = await m
        .getRepository(Recommendation)
        .createQueryBuilder('r')
        .where('r.applicationId = :id', { id: app.id })
        .orderBy('r.createdAt', 'DESC')
        .addOrderBy('r.id', 'DESC')
        .getOneOrFail();

      const acknowledged = dto.overrideAcknowledged === true;
      let secondApproval = false;
      if (dto.action === 'APPROVE') {
        if (rec.action === 'DECLINE') {
          throw new ConflictException('The officer recommended a decline; confirm the decline or return the application.');
        }
        if (rec.officerId === approver.id) {
          throw new ForbiddenException('You recommended this application; a different approver must decide it.');
        }
        const decision = await m.getRepository(DecisionRecord).findOneByOrFail({ applicationId: app.id });
        if (!checkAuthority(approver, rec.amountCentavos!, decision.grade)) throw new ForbiddenException(authorityText(approver));
        if (rec.overrideLevel === 'ABOVE' && !acknowledged) {
          throw new ValidationFailedException([
            {
              field: 'overrideAcknowledged',
              message:
                'This recommendation overrides the requested terms by ₱50,000 or more; confirm that your approval is the required second approval.',
            },
          ]);
        }
        secondApproval = rec.overrideLevel === 'ABOVE';
      }

      const approve = dto.action === 'APPROVE';
      const saved = await m.save(
        m.create(ApprovalDecision, {
          applicationId: app.id,
          recommendationId: rec.id,
          approverId: approver.id,
          action: dto.action,
          declineReason: dto.action === 'DECLINE' ? dto.declineReason! : null,
          note: dto.note?.trim() || null,
          overrideAcknowledged: acknowledged,
          secondApprovalOfOverride: secondApproval,
          amountCentavos: approve ? rec.amountCentavos : null,
          tenorMonths: approve ? rec.tenorMonths : null,
          monthlyRatePct: approve ? rec.monthlyRatePct : null,
          interestCentavos: approve ? rec.interestCentavos : null,
          totalRepayableCentavos: approve ? rec.totalRepayableCentavos : null,
        }),
      );

      const to = { APPROVE: ApplicationStatus.APPROVED, DECLINE: ApplicationStatus.DECLINED, RETURN: ApplicationStatus.REFERRED }[dto.action];
      const action = { APPROVE: 'APPLICATION_APPROVED', DECLINE: 'APPLICATION_DECLINED', RETURN: 'RETURNED_TO_OFFICER' }[dto.action];
      await this.transition(m, app, to, {
        actorId: approver.id,
        actorRole: approver.role,
        action,
        detail: {
          approvalDecisionId: saved.id,
          recommendationId: rec.id,
          ...(approve
            ? {
                approvedTerms: termsJson({
                  amountCentavos: rec.amountCentavos!,
                  tenorMonths: rec.tenorMonths!,
                  monthlyRatePct: rec.monthlyRatePct!,
                  interestCentavos: rec.interestCentavos!,
                  totalRepayableCentavos: rec.totalRepayableCentavos!,
                }),
                overrideLevel: rec.overrideLevel,
                secondApprovalOfOverride: secondApproval,
              }
            : {}),
          ...(saved.declineReason ? { declineReason: saved.declineReason } : {}),
          ...(saved.note ? { note: saved.note } : {}),
        },
      });
      return { ...approvalView(saved), applicationStatus: to };
    });
  }

  // ---------- reads ----------

  async review(applicationId: string) {
    await this.assertApplication(applicationId);
    const order = { createdAt: 'ASC' as const, id: 'ASC' as const };
    const [requests, recommendations, decisions] = await Promise.all([
      this.ds.getRepository(InfoRequest).find({ where: { applicationId }, order: { requestedAt: 'ASC', id: 'ASC' } }),
      this.ds.getRepository(Recommendation).find({ where: { applicationId }, order }),
      this.ds.getRepository(ApprovalDecision).find({ where: { applicationId }, order }),
    ]);
    return {
      applicationId,
      infoRequests: requests.map(infoRequestView),
      recommendations: recommendations.map(recommendationView),
      approvalDecisions: decisions.map(approvalView),
    };
  }
}
