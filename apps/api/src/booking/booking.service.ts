import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { CORE_BANKING, DISBURSEMENT, E_SIGNATURE, ProviderUnavailableError } from '@whitebank/contracts';
import type { CoreBankingPort, DisbursementPort, ESignaturePort, LoanAccountCreated, Payout } from '@whitebank/contracts';
import {
  ApplicationStatus, approvedTerms, ApprovedTerms, buildSchedule, effectiveAnnualRate, LATE_PAYMENT_PENALTY, LOAN_DOCUMENTS,
  parseCentavos, processingFee, reconcile, Role, ScheduleRow,
} from '@whitebank/core';
import type { Clock } from '@whitebank/core';
import { randomBytes } from 'node:crypto';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { Activity, CaseTransactions } from '../common/case-transactions';
import { CLOCK } from '../common/clock';
import { withDeadline } from '../common/with-deadline';
import {
  Applicant, ApprovalDecision, Booking, DecisionRecord, LoanAccount, LoanApplication, LoanOffer, RepaymentInstalment, StaffUser,
} from '../database/entities';
import { bookingView, loanAccountView, offerView } from './views';

const BORROWER_ROLE = 'BORROWER';
const SYSTEM_ROLE = 'SYSTEM';
const DUPLICATE = 'Already submitted. Duplicate blocked.';
const ESIGN_DOWN = 'The e-signature service is unavailable; nothing was signed. Try again.';
const AFTER_SIGNING: readonly ApplicationStatus[] = [
  ApplicationStatus.BOOKING_PENDING_CHECK, ApplicationStatus.BOOKING_FAILED, ApplicationStatus.BOOKED, ApplicationStatus.DISBURSED,
];
export const ACCOUNT_NUMBER_RE = /^LN-\d{4}-\d{4,}$/;

const isUniqueViolation = (e: unknown) =>
  e instanceof QueryFailedError && (e.driverError as { code?: string } | undefined)?.code === '23505';

/**
 * Offer acceptance, booking maker-checker and idempotent booking execution (design D1–D7). Every
 * state change runs in the shared locked case transaction; core and payout calls are keyed by
 * immutable idempotency keys, so no retry or crash can create a second account or payout.
 */
@Injectable()
export class BookingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @Inject(E_SIGNATURE) private readonly esign: ESignaturePort,
    @Inject(CORE_BANKING) private readonly core: CoreBankingPort,
    @Inject(DISBURSEMENT) private readonly payouts: DisbursementPort,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly config: ConfigService,
    private readonly cases: CaseTransactions,
  ) {}

  private get timeout(): number {
    return this.config.getOrThrow<number>('PROVIDER_TIMEOUT_MS');
  }

  // ---------- offer acceptance (design D2, D3) ----------

  async accept(applicationId: string, user: StaffUser) {
    if (!this.config.get<boolean>('SIMULATOR_CONTROLS_ENABLED')) throw new NotFoundException('Simulator controls are not available.');
    const app = await this.cases.assertApplication(applicationId);
    this.cases.requireStatus(app, ApplicationStatus.APPROVED, 'accepting the offer');
    const applicant = await this.ds.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });

    // Sign outside the transaction, then re-check under the lock (design D3).
    let signed;
    try {
      signed = await withDeadline(
        this.esign.signPackage({ applicationReference: app.reference, signerName: applicant.fullName, documents: [...LOAN_DOCUMENTS] }),
        this.timeout,
        this.esign.provider,
      );
    } catch (e) {
      if (e instanceof ProviderUnavailableError) throw new ServiceUnavailableException(ESIGN_DOWN);
      throw e;
    }

    return this.cases.locked(applicationId, async (m, locked) => {
      const actor = await this.cases.actingUser(m, user, [Role.LOAN_OFFICER, Role.LOAN_OPERATIONS]);
      this.cases.requireStatus(locked, ApplicationStatus.APPROVED, 'accepting the offer');
      const terms = await this.approvedTermsOf(m, locked);
      const fee = processingFee(terms.amountCentavos);
      const schedule = buildSchedule({
        principal: terms.amountCentavos, interest: terms.interestCentavos, tenor: terms.tenorMonths, disbursementDate: this.clock.today(),
      });
      let offer: LoanOffer;
      try {
        offer = await m.save(
          m.create(LoanOffer, {
            applicationId: locked.id,
            amountCentavos: terms.amountCentavos,
            tenorMonths: terms.tenorMonths,
            monthlyRatePct: terms.monthlyRatePct,
            interestCentavos: terms.interestCentavos,
            totalRepayableCentavos: terms.totalRepayableCentavos,
            processingFeeCentavos: fee,
            netProceedsCentavos: terms.amountCentavos - fee,
            instalmentCentavos: schedule[0].totalCentavos,
            lastInstalmentCentavos: schedule[schedule.length - 1].totalCentavos,
            effectiveAnnualRatePct: effectiveAnnualRate(terms.amountCentavos - fee, schedule),
            latePaymentPenalty: LATE_PAYMENT_PENALTY,
            termsSource: terms.termsSource,
            documents: [...LOAN_DOCUMENTS],
            signatureProvider: signed.provider,
            signatureSimulated: signed.simulated,
            envelopeReference: signed.envelopeReference,
            signedAt: new Date(signed.signedAt),
            acceptedBySimulationOf: actor.id,
          }),
        );
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictException(`Application ${locked.reference} already has a signed offer.`);
        throw e;
      }
      await this.cases.transition(m, locked, ApplicationStatus.DOCUMENTS_SIGNED, {
        actorId: null,
        actorRole: BORROWER_ROLE,
        action: 'OFFER_ACCEPTED_AND_SIGNED',
        detail: {
          offerId: offer.id,
          envelopeReference: offer.envelopeReference,
          documents: offer.documents,
          signatureProvider: offer.signatureProvider,
          simulated: true,
          simulatedBy: actor.id,
        },
      });
      return { ...offerView(offer), applicationStatus: ApplicationStatus.DOCUMENTS_SIGNED };
    });
  }

  private async approvedTermsOf(m: EntityManager, app: LoanApplication): Promise<ApprovedTerms> {
    const decision = await m.getRepository(DecisionRecord).findOneBy({ applicationId: app.id });
    const latestApproval = await m
      .getRepository(ApprovalDecision)
      .createQueryBuilder('d')
      .where('d.applicationId = :id', { id: app.id })
      .orderBy('d.createdAt', 'DESC')
      .addOrderBy('d.id', 'DESC')
      .getOne();
    return approvedTerms({
      requested: { amountCentavos: app.amountCentavos, tenorMonths: app.tenorMonths },
      decision: decision ? { outcome: decision.outcome, grade: decision.grade, terms: decision.terms } : null,
      latestApproval: latestApproval ?? null,
    });
  }

  async offer(applicationId: string) {
    await this.cases.assertApplication(applicationId);
    const offer = await this.ds.getRepository(LoanOffer).findOneBy({ applicationId });
    if (!offer) throw new NotFoundException('This application has no signed offer yet.');
    return offerView(offer);
  }

  // ---------- booking submission (design D5) ----------

  async submit(applicationId: string, user: StaffUser) {
    try {
      return await this.cases.locked(applicationId, async (m, app) => {
        const maker = await this.cases.actingUser(m, user, Role.LOAN_OPERATIONS);
        if (AFTER_SIGNING.includes(app.status)) throw new ConflictException(DUPLICATE);
        this.cases.requireStatus(app, ApplicationStatus.DOCUMENTS_SIGNED, 'submitting a booking');
        const applicant = await m.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });
        if (!applicant.disbursementAccount) throw new ConflictException('No verified disbursement account on file.');
        const key = (prefix: string) => `${prefix}-${app.reference}-${randomBytes(4).toString('hex')}`;
        const booking = await m.save(
          m.create(Booking, {
            applicationId: app.id,
            coreIdempotencyKey: key('bk'),
            disbursementIdempotencyKey: key('db'),
            makerId: maker.id,
            destinationAccount: applicant.disbursementAccount,
            checkerId: null,
            attempts: 0,
            lastError: null,
            accountNumber: null,
          }),
        );
        await this.cases.transition(m, app, ApplicationStatus.BOOKING_PENDING_CHECK, {
          actorId: maker.id,
          actorRole: maker.role,
          action: 'BOOKING_SUBMITTED',
          detail: {
            bookingId: booking.id,
            coreIdempotencyKey: booking.coreIdempotencyKey,
            disbursementIdempotencyKey: booking.disbursementIdempotencyKey,
          },
        });
        return { ...bookingView(booking), applicationStatus: ApplicationStatus.BOOKING_PENDING_CHECK };
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(DUPLICATE);
      throw e;
    }
  }

  // ---------- check and retry (design D4) ----------

  async approve(applicationId: string, user: StaffUser) {
    return this.cases.locked(applicationId, async (m, app) => {
      const checker = await this.cases.actingUser(m, user, Role.LOAN_OPS_SUPERVISOR);
      this.cases.requireStatus(app, ApplicationStatus.BOOKING_PENDING_CHECK, 'approving a booking');
      const booking = await m.getRepository(Booking).findOneByOrFail({ applicationId: app.id });
      if (booking.makerId === checker.id) throw new ForbiddenException('You prepared this booking; a different user must approve it.');
      booking.checkerId = checker.id;
      booking.checkedAt = new Date();
      return this.execute(m, app, booking, checker, 'BOOKING_APPROVED');
    });
  }

  async retry(applicationId: string, user: StaffUser) {
    return this.cases.locked(applicationId, async (m, app) => {
      const actor = await this.cases.actingUser(m, user, [Role.LOAN_OPERATIONS, Role.LOAN_OPS_SUPERVISOR]);
      this.cases.requireStatus(app, [ApplicationStatus.BOOKING_FAILED, ApplicationStatus.BOOKED], 'retrying a booking');
      const booking = await m.getRepository(Booking).findOneByOrFail({ applicationId: app.id });
      return this.execute(m, app, booking, actor, 'BOOKING_RETRIED');
    });
  }

  /**
   * One booking attempt inside the locked transaction: create the account (if not yet stored), then
   * pay out (if not yet paid). Each external call reuses the booking's keys. Failures are recorded
   * and committed; they never throw out of the transaction.
   */
  private async execute(m: EntityManager, app: LoanApplication, booking: Booking, actor: StaffUser, action: string) {
    booking.attempts += 1;
    const systemEntries: Activity[] = [];
    const system = (a: string, detail: Record<string, unknown>) => systemEntries.push({ actorId: null, actorRole: SYSTEM_ROLE, action: a, detail });
    const offer = await m.getRepository(LoanOffer).findOneByOrFail({ applicationId: app.id });
    const applicant = await m.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });

    let to: ApplicationStatus = ApplicationStatus.BOOKING_FAILED;
    let storeError: string | null = null;
    if (booking.accountNumber === null) {
      const created = await this.createAccount(booking, offer, app, applicant);
      if ('error' in created) {
        booking.lastError = created.error;
        system('BOOKING_FAILED', { error: created.error, coreIdempotencyKey: booking.coreIdempotencyKey, attempt: booking.attempts });
      } else if ((storeError = await this.tryStoreAccount(m, app, booking, offer, created.account, created.rows)) !== null) {
        booking.lastError = storeError;
        system('BOOKING_FAILED', { error: storeError, coreIdempotencyKey: booking.coreIdempotencyKey, attempt: booking.attempts });
      } else {
        booking.accountNumber = created.account.accountNumber;
        system('LOAN_ACCOUNT_CREATED', {
          accountNumber: created.account.accountNumber,
          existing: !created.account.created,
          provider: created.account.provider,
          simulated: created.account.simulated,
          instalments: created.rows.length,
          coreIdempotencyKey: booking.coreIdempotencyKey,
        });
      }
    }

    if (booking.accountNumber !== null && booking.payoutReference === null) {
      const paid = await this.payOut(booking, offer);
      if ('error' in paid) {
        booking.lastError = paid.error;
        to = ApplicationStatus.BOOKED;
        system('DISBURSEMENT_FAILED', { error: paid.error, disbursementIdempotencyKey: booking.disbursementIdempotencyKey, attempt: booking.attempts });
      } else {
        booking.payoutReference = paid.payout.payoutReference;
        booking.payoutAmountCentavos = offer.netProceedsCentavos;
        booking.payoutDestination = booking.destinationAccount;
        booking.payoutProvider = paid.payout.provider;
        booking.payoutSimulated = paid.payout.simulated;
        booking.disbursedAt = new Date(paid.payout.disbursedAt);
        booking.lastError = null;
        to = ApplicationStatus.DISBURSED;
        system('FUNDS_DISBURSED', {
          accountNumber: booking.accountNumber,
          payoutReference: booking.payoutReference,
          amountCentavos: offer.netProceedsCentavos.toString(),
          destination: booking.payoutDestination,
          provider: paid.payout.provider,
          simulated: paid.payout.simulated,
          existing: !paid.payout.created,
        });
      }
    }

    await m.save(booking);
    await this.cases.transition(m, app, to, {
      actorId: actor.id,
      actorRole: actor.role,
      action,
      detail: { bookingId: booking.id, attempt: booking.attempts, accountNumber: booking.accountNumber, lastError: booking.lastError },
    });
    for (const entry of systemEntries) await this.cases.log(m, app.id, entry, null, null);
    return { ...bookingView(booking), applicationStatus: to };
  }

  private async createAccount(
    booking: Booking, offer: LoanOffer, app: LoanApplication, applicant: Applicant,
  ): Promise<{ account: LoanAccountCreated; rows: ScheduleRow[] } | { error: string }> {
    let account: LoanAccountCreated;
    try {
      account = await withDeadline(
        this.core.createLoanAccount({
          idempotencyKey: booking.coreIdempotencyKey,
          applicationReference: app.reference,
          borrowerName: applicant.fullName,
          principalCentavos: offer.amountCentavos.toString(),
          interestCentavos: offer.interestCentavos.toString(),
          tenorMonths: offer.tenorMonths,
          monthlyRatePct: offer.monthlyRatePct,
          disbursementDate: this.clock.today(),
        }),
        this.timeout,
        this.core.provider,
      );
    } catch (e) {
      const reason = e instanceof ProviderUnavailableError ? e.reason : 'ERROR';
      return {
        error:
          reason === 'TIMEOUT'
            ? `Core banking timeout after ${this.timeout} ms; it is not known whether the account was created. Retry uses the same key ${booking.coreIdempotencyKey}.`
            : `Core banking unavailable (${reason}). Retry uses the same key ${booking.coreIdempotencyKey}.`,
      };
    }
    let rows: ScheduleRow[];
    try {
      rows = account.schedule.map((r) => ({
        number: r.number,
        dueDate: r.dueDate,
        principalCentavos: parseCentavos(r.principalCentavos),
        interestCentavos: parseCentavos(r.interestCentavos),
        totalCentavos: parseCentavos(r.totalCentavos),
      }));
    } catch {
      return { error: `Core schedule is malformed (amounts are not integer centavo strings) for key ${booking.coreIdempotencyKey}.` };
    }
    const check = reconcile(rows, offer.amountCentavos, offer.interestCentavos);
    if (!check.reconciled || rows.length !== offer.tenorMonths) {
      return {
        error:
          `Core schedule does not reconcile: ${rows.length} rows, principal ${check.principalCentavos}, interest ${check.interestCentavos}, ` +
          `total ${check.totalCentavos}; expected ${offer.tenorMonths} rows, ${offer.amountCentavos}, ${offer.interestCentavos}, ${offer.totalRepayableCentavos}.`,
      };
    }
    // ADR 0002 R4: the core's schedule must be exactly the agreed schedule for its disbursement date.
    let expected: ScheduleRow[];
    try {
      expected = buildSchedule({
        principal: offer.amountCentavos, interest: offer.interestCentavos, tenor: offer.tenorMonths, disbursementDate: account.disbursementDate,
      });
    } catch {
      return { error: `Core returned an invalid disbursement date "${account.disbursementDate}" for key ${booking.coreIdempotencyKey}.` };
    }
    const differs = expected.findIndex(
      (e, i) =>
        rows[i].number !== e.number || rows[i].dueDate !== e.dueDate || rows[i].principalCentavos !== e.principalCentavos ||
        rows[i].interestCentavos !== e.interestCentavos || rows[i].totalCentavos !== e.totalCentavos,
    );
    if (differs >= 0) {
      const g = rows[differs];
      const e = expected[differs];
      return {
        error:
          `Core schedule does not match the agreed terms (ADR 0002 R4) at row ${e.number}: got ${g.dueDate} ${g.principalCentavos}/${g.interestCentavos}/${g.totalCentavos}, ` +
          `expected ${e.dueDate} ${e.principalCentavos}/${e.interestCentavos}/${e.totalCentavos}.`,
      };
    }
    return { account, rows };
  }

  /** Stores the account under a savepoint, so a storage failure is recorded instead of escaping. */
  private async tryStoreAccount(
    m: EntityManager, app: LoanApplication, booking: Booking, offer: LoanOffer, account: LoanAccountCreated, rows: ScheduleRow[],
  ): Promise<string | null> {
    await m.query('SAVEPOINT store_account');
    try {
      await this.storeAccount(m, app, booking, offer, account, rows);
      await m.query('RELEASE SAVEPOINT store_account');
      return null;
    } catch (e) {
      await m.query('ROLLBACK TO SAVEPOINT store_account');
      return `Could not store core account ${account.accountNumber}: ${e instanceof Error ? e.message : String(e)}. Retry uses the same key ${booking.coreIdempotencyKey}.`;
    }
  }

  private async storeAccount(
    m: EntityManager, app: LoanApplication, booking: Booking, offer: LoanOffer, account: LoanAccountCreated, rows: ScheduleRow[],
  ) {
    await m.insert(LoanAccount, {
      accountNumber: account.accountNumber,
      applicationId: app.id,
      bookingId: booking.id,
      principalCentavos: offer.amountCentavos,
      interestCentavos: offer.interestCentavos,
      totalRepayableCentavos: offer.totalRepayableCentavos,
      tenorMonths: offer.tenorMonths,
      monthlyRatePct: offer.monthlyRatePct,
      disbursementDate: account.disbursementDate,
      firstDueDate: rows[0].dueDate,
      maturityDate: rows[rows.length - 1].dueDate,
      provider: account.provider,
      simulated: account.simulated,
    });
    await m.insert(
      RepaymentInstalment,
      rows.map((r) => ({
        accountNumber: account.accountNumber,
        number: r.number,
        dueDate: r.dueDate,
        principalCentavos: r.principalCentavos,
        interestCentavos: r.interestCentavos,
        totalCentavos: r.totalCentavos,
      })),
    );
  }

  private async payOut(booking: Booking, offer: LoanOffer): Promise<{ payout: Payout } | { error: string }> {
    try {
      const payout = await withDeadline(
        this.payouts.disburse({
          idempotencyKey: booking.disbursementIdempotencyKey,
          accountNumber: booking.accountNumber!,
          amountCentavos: offer.netProceedsCentavos.toString(),
          destinationAccount: booking.destinationAccount,
        }),
        this.timeout,
        this.payouts.provider,
      );
      return { payout };
    } catch (e) {
      const reason = e instanceof ProviderUnavailableError ? e.reason : 'ERROR';
      return { error: `Disbursement ${reason === 'TIMEOUT' ? `timeout after ${this.timeout} ms` : `unavailable (${reason})`}. Retry uses the same key ${booking.disbursementIdempotencyKey}.` };
    }
  }

  // ---------- reads ----------

  async booking(applicationId: string) {
    await this.cases.assertApplication(applicationId);
    const booking = await this.ds.getRepository(Booking).findOneBy({ applicationId });
    if (!booking) throw new NotFoundException('This application has no booking yet.');
    return bookingView(booking);
  }

  async account(accountNumber: string) {
    if (!ACCOUNT_NUMBER_RE.test(accountNumber)) throw new BadRequestException(`"${accountNumber}" is not a loan account number (LN-yyyy-nnnn).`);
    const account = await this.ds.getRepository(LoanAccount).findOneBy({ accountNumber });
    if (!account) throw new NotFoundException(`Loan account ${accountNumber} not found`);
    const [rows, app] = await Promise.all([
      this.ds.getRepository(RepaymentInstalment).find({ where: { accountNumber }, order: { number: 'ASC' } }),
      this.ds.getRepository(LoanApplication).findOneByOrFail({ id: account.applicationId }),
    ]);
    const applicant = await this.ds.getRepository(Applicant).findOneByOrFail({ id: app.applicantId });
    return loanAccountView(account, rows, { reference: app.reference, borrowerName: applicant.fullName, disbursementAccount: applicant.disbursementAccount });
  }
}
