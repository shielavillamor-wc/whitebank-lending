import { ProviderUnavailableError } from '@whitebank/contracts';
import { Repository } from 'typeorm';
import { Applicant } from '../database/entities';
import { SimAml } from './sim-aml';
import { SimBureau } from './sim-bureau';
import { SimESign } from './sim-esign';
import { SimStatements } from './sim-statements';
import { SimulatorControl } from './simulator-control.service';
import { withDeadline } from '../common/with-deadline';

const joel = {
  id: 'a-joel', fullName: 'Joel Reyes', dateOfBirth: '1999-07-22', bureauFile: 'THIN', existingDefault: false, sanctionsFlag: false,
  statementIncomeCentavos: 5_480_000n, declaredIncomeCentavos: 5_600_000n, obligationsCentavos: 600_000n,
};
const ramon = { id: 'a-ramon', fullName: 'Ramon Cruz', dateOfBirth: '1974-05-09', bureauFile: 'FULL', existingDefault: false, sanctionsFlag: true };
const maria = { id: 'a-maria', fullName: 'Maria Santos', dateOfBirth: '1995-03-14', bureauFile: 'FULL', existingDefault: false, sanctionsFlag: false };
const rows = [joel, ramon, maria];

const repo = {
  findOneBy: async (where: Partial<Applicant>) =>
    rows.find((r) => Object.entries(where).every(([k, v]) => (r as Record<string, unknown>)[k] === v)) ?? null,
  findOneByOrFail: async (where: Partial<Applicant>) => {
    const r = rows.find((x) => Object.entries(where).every(([k, v]) => (x as Record<string, unknown>)[k] === v));
    if (!r) throw new Error('not found');
    return r;
  },
} as unknown as Repository<Applicant>;

describe('simulated providers', () => {
  let control: SimulatorControl;
  let bureau: SimBureau;
  let aml: SimAml;

  beforeEach(() => {
    control = new SimulatorControl();
    bureau = new SimBureau(repo, control, 50);
    aml = new SimAml(repo, control, 50);
  });

  it('reports a thin file for Joel Reyes (scenario "Simulated bureau report")', async () => {
    const r = await bureau.getReport({ applicantId: 'a-joel', fullName: 'Joel Reyes', dateOfBirth: '1999-07-22', governmentId: 'x' });
    expect(r).toMatchObject({ provider: 'SimBureau', simulated: true, fileType: 'THIN', tradeLines: 1, existingDefault: false, recentMissedPayment: false });
    expect(r.reference).toMatch(/^SB-[0-9A-F]{8}$/);
  });

  it('screens Ramon Cruz as a match and Maria Santos as clear (scenario "Simulated AML screening")', async () => {
    expect(await aml.screen({ fullName: 'Ramon Cruz', dateOfBirth: '1974-05-09' })).toMatchObject({
      provider: 'SimAML', simulated: true, match: true, list: 'Synthetic sanctions list',
    });
    expect(await aml.screen({ fullName: 'Maria Santos', dateOfBirth: '1995-03-14' })).toMatchObject({
      provider: 'SimAML', simulated: true, match: false, list: null,
    });
  });

  it('fails immediately in OUTAGE mode', async () => {
    control.set('credit-bureau', 'OUTAGE');
    control.set('aml-screening', 'OUTAGE');
    await expect(bureau.getReport({ applicantId: 'a-joel', fullName: '', dateOfBirth: '', governmentId: '' })).rejects.toMatchObject({ reason: 'OUTAGE', provider: 'SimBureau' });
    await expect(aml.screen({ fullName: 'Maria Santos', dateOfBirth: '1995-03-14' })).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it('times out within the deadline in TIMEOUT mode', async () => {
    control.set('credit-bureau', 'TIMEOUT');
    const started = Date.now();
    const call = withDeadline(bureau.getReport({ applicantId: 'a-joel', fullName: '', dateOfBirth: '', governmentId: '' }), 50, 'SimBureau');
    await expect(call).rejects.toMatchObject({ reason: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('lists both simulators and resets to NORMAL', () => {
    control.set('aml-screening', 'TIMEOUT');
    expect(control.list()).toEqual([
      { service: 'credit-bureau', provider: 'SimBureau', mode: 'NORMAL', simulated: true },
      { service: 'aml-screening', provider: 'SimAML', mode: 'TIMEOUT', simulated: true },
      { service: 'statement-analysis', provider: 'SimStatements', mode: 'NORMAL', simulated: true },
      { service: 'e-signature', provider: 'SimESign', mode: 'NORMAL', simulated: true },
      { service: 'core-banking', provider: 'SimCore', mode: 'NORMAL', simulated: true },
      { service: 'disbursement', provider: 'SimPayouts', mode: 'NORMAL', simulated: true },
    ]);
    control.reset();
    expect(control.mode('aml-screening')).toBe('NORMAL');
  });

  it('analyses Joel Reyes\' statements (scenario "Simulated analysis for Joel Reyes")', async () => {
    const stmts = new SimStatements(repo, control, 50);
    const r = await stmts.analyse({ applicantId: 'a-joel', fullName: 'Joel Reyes' });
    expect(r).toMatchObject({
      provider: 'SimStatements', simulated: true, months: 3,
      averageSalaryCreditCentavos: '5480000', recurringObligationsCentavos: '600000',
    });
    expect(r.reference).toMatch(/^SS-[0-9A-F]{8}$/);
  });

  it('fails in OUTAGE and TIMEOUT modes (scenario "Statement analysis outage")', async () => {
    const stmts = new SimStatements(repo, control, 50);
    control.set('statement-analysis', 'OUTAGE');
    await expect(stmts.analyse({ applicantId: 'a-joel', fullName: 'Joel Reyes' })).rejects.toMatchObject({ reason: 'OUTAGE', provider: 'SimStatements' });
    control.set('statement-analysis', 'TIMEOUT');
    const started = Date.now();
    await expect(withDeadline(stmts.analyse({ applicantId: 'a-joel', fullName: 'Joel Reyes' }), 50, 'SimStatements')).rejects.toMatchObject({ reason: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('signs a document package (scenario "Simulated e-signature")', async () => {
    const esign = new SimESign(control, 50);
    const r = await esign.signPackage({ applicationReference: 'APP-1001', signerName: 'Maria Santos', documents: ['LOAN_AGREEMENT', 'DISCLOSURE_STATEMENT', 'PROMISSORY_NOTE'] });
    expect(r).toMatchObject({ provider: 'SimESign', simulated: true });
    expect(r.envelopeReference).toMatch(/^ENV-[0-9A-F]{8}$/);
    expect(Number.isNaN(Date.parse(r.signedAt))).toBe(false);
    control.set('e-signature', 'OUTAGE');
    await expect(esign.signPackage({ applicationReference: 'APP-1001', signerName: 'x', documents: ['LOAN_AGREEMENT'] })).rejects.toMatchObject({ reason: 'OUTAGE' });
  });

  it('allows TIMEOUT_AFTER_CREATE only on the core', () => {
    expect(() => control.set('credit-bureau', 'TIMEOUT_AFTER_CREATE')).toThrow(RangeError);
    control.set('core-banking', 'TIMEOUT_AFTER_CREATE');
    expect(control.mode('core-banking')).toBe('TIMEOUT_AFTER_CREATE');
  });

  it('withDeadline passes through a fast result', async () => {
    await expect(withDeadline(Promise.resolve(42), 50, 'X')).resolves.toBe(42);
  });
});
