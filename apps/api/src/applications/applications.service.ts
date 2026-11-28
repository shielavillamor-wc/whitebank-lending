import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApplicationStatus, CONSENT_TERMS_VERSION, formatPeso, OPEN_APPLICATION_STATUSES, parseCentavos } from '@whitebank/core';
import type { Role } from '@whitebank/core';
import { DataSource, In, QueryFailedError } from 'typeorm';
import { FieldError, ValidationFailedException } from '../common/problem-details';
import { Applicant, CaseActivity, DecisionRecord, LoanApplication, LoanProduct, StaffUser } from '../database/entities';
import { DecisionService } from './decision.service';
import { CreateApplicationDto } from './dto';
import { activityView, applicationView } from './views';

const OPEN_INDEX = 'loan_application_open_uq';

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger('ApplicationsService');

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly decisions: DecisionService,
  ) {}

  /**
   * Captures an application, then decides it. If the decision step fails the application stays
   * SUBMITTED and is still returned (spec "Captured work is never lost").
   */
  async capture(dto: CreateApplicationDto, officer: StaffUser) {
    const { applicant, product, amount } = await this.validate(dto);
    const id = await this.insert(dto, officer, applicant, product, amount);
    try {
      await this.decisions.decideApplication(id);
    } catch (e) {
      this.logger.error(`Decision failed after capture of ${id}; it stays SUBMITTED: ${e instanceof Error ? e.stack : String(e)}`);
    }
    return this.get(id);
  }

  private async validate(dto: CreateApplicationDto) {
    const errors: FieldError[] = [];
    const [applicant, product] = await Promise.all([
      this.ds.getRepository(Applicant).findOneBy({ id: dto.applicantId }),
      this.ds.getRepository(LoanProduct).findOneBy({ code: dto.productCode }),
    ]);
    if (!applicant) errors.push({ field: 'applicantId', message: 'No applicant exists with this id.' });
    if (!product) errors.push({ field: 'productCode', message: `Unknown loan product "${dto.productCode}".` });
    const amount = parseCentavos(dto.amountCentavos);
    if (product) {
      if (amount < product.minAmountCentavos || amount > product.maxAmountCentavos) {
        errors.push({
          field: 'amountCentavos',
          message: `Amount must be between ${formatPeso(product.minAmountCentavos)} and ${formatPeso(product.maxAmountCentavos)}.`,
        });
      }
      if (dto.tenorMonths < product.minTenorMonths || dto.tenorMonths > product.maxTenorMonths) {
        errors.push({ field: 'tenorMonths', message: `Tenor must be ${product.minTenorMonths} to ${product.maxTenorMonths} months.` });
      }
    }
    if (errors.length) throw new ValidationFailedException(errors);
    return { applicant: applicant!, product: product!, amount };
  }

  private async insert(dto: CreateApplicationDto, officer: StaffUser, applicant: Applicant, product: LoanProduct, amount: bigint) {
    try {
      return await this.ds.transaction(async (m) => {
        const [{ reference }] = await m.query(`SELECT 'APP-' || nextval('application_reference_seq') AS reference`);
        const capturedAt = new Date();
        const app = await m.save(
          m.create(LoanApplication, {
            reference,
            applicantId: applicant.id,
            productCode: product.code,
            productConfigVersion: product.configVersion,
            amountCentavos: amount,
            tenorMonths: dto.tenorMonths,
            status: ApplicationStatus.SUBMITTED,
            consentCreditCheck: dto.consent.creditCheck,
            consentDataProcessing: dto.consent.dataProcessing,
            consentTerms: dto.consent.termsAccepted,
            termsVersion: CONSENT_TERMS_VERSION,
            consentCapturedAt: capturedAt,
            channel: 'BACKOFFICE',
            createdBy: officer.id,
          }),
        );
        await m.insert(CaseActivity, {
          applicationId: app.id,
          actorId: officer.id,
          actorRole: officer.role,
          action: 'APPLICATION_SUBMITTED',
          fromStatus: null,
          toStatus: ApplicationStatus.SUBMITTED,
          detail: {
            reference,
            amountCentavos: amount.toString(),
            tenorMonths: dto.tenorMonths,
            productConfigVersion: product.configVersion,
            consent: { termsVersion: CONSENT_TERMS_VERSION, channel: 'BACKOFFICE' },
          },
        });
        return app.id;
      });
    } catch (e) {
      const driver = e instanceof QueryFailedError ? (e.driverError as { code?: string; constraint?: string }) : undefined;
      if (driver?.code === '23505' && driver.constraint === OPEN_INDEX) {
        const open = await this.ds.getRepository(LoanApplication).findOneBy({
          applicantId: applicant.id, productCode: product.code, status: In([...OPEN_APPLICATION_STATUSES]),
        });
        throw new ConflictException(
          `${applicant.fullName} already has an open ${product.name} application${open ? ` (${open.reference})` : ''}.`,
        );
      }
      throw e;
    }
  }

  async list(status?: ApplicationStatus) {
    const apps = await this.ds.getRepository(LoanApplication).find({
      where: status ? { status } : {},
      order: { createdAt: 'DESC', reference: 'DESC' },
    });
    return this.views(apps);
  }

  async get(id: string) {
    const app = await this.ds.getRepository(LoanApplication).findOneBy({ id });
    if (!app) throw new NotFoundException(`Application ${id} not found`);
    return (await this.views([app]))[0];
  }

  private async views(apps: LoanApplication[]) {
    if (apps.length === 0) return [];
    const ids = apps.map((a) => a.id);
    const [applicants, staff, decisions] = await Promise.all([
      this.ds.getRepository(Applicant).findBy({ id: In([...new Set(apps.map((a) => a.applicantId))]) }),
      this.ds.getRepository(StaffUser).findBy({ id: In([...new Set(apps.map((a) => a.createdBy))]) }),
      this.ds.getRepository(DecisionRecord).findBy({ applicationId: In(ids) }),
    ]);
    const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
    const applicantsById = byId(applicants);
    const staffById = byId(staff);
    const decisionByApp = new Map(decisions.map((d) => [d.applicationId, d]));
    return apps.map((a) =>
      applicationView(a, applicantsById.get(a.applicantId)!, staffById.get(a.createdBy)!, decisionByApp.get(a.id) ?? null),
    );
  }

  async activity(id: string, viewer: Role) {
    if (!(await this.ds.getRepository(LoanApplication).existsBy({ id }))) throw new NotFoundException(`Application ${id} not found`);
    const entries = await this.ds.getRepository(CaseActivity).find({ where: { applicationId: id }, order: { createdAt: 'ASC', id: 'ASC' } });
    const actorIds = [...new Set(entries.map((e) => e.actorId).filter((x): x is string => x !== null))];
    const actors = actorIds.length ? await this.ds.getRepository(StaffUser).findBy({ id: In(actorIds) }) : [];
    const names = new Map(actors.map((s) => [s.id, s.displayName]));
    return entries.map((e) => activityView(e, e.actorId ? names.get(e.actorId) : undefined, viewer));
  }

  async decision(id: string) {
    if (!(await this.ds.getRepository(LoanApplication).existsBy({ id }))) throw new NotFoundException(`Application ${id} not found`);
    const record = await this.ds.getRepository(DecisionRecord).findOneBy({ applicationId: id });
    if (!record) throw new NotFoundException('This application has not been decided yet.');
    return record;
  }
}
