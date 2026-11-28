import { Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ageOn, Role } from '@whitebank/core';
import type { Clock } from '@whitebank/core';
import { Repository } from 'typeorm';
import { CLOCK } from '../common/clock';
import { Roles } from '../common/roles.decorator';
import { Applicant } from '../database/entities';

const s = (v: bigint | null) => (v === null ? null : v.toString());

/** Explicit allow-list of fields; the raw government ID is never serialized. */
export function toApplicantView(a: Applicant, today: string) {
  return {
    id: a.id,
    fullName: a.fullName,
    dateOfBirth: a.dateOfBirth,
    age: ageOn(a.dateOfBirth, today),
    employer: a.employer,
    declaredIncomeCentavos: s(a.declaredIncomeCentavos),
    verifiedIncomeCentavos: s(a.verifiedIncomeCentavos),
    obligationsCentavos: s(a.obligationsCentavos),
    customerSince: a.customerSince,
    bureauFile: a.bureauFile,
    sanctionsFlag: a.sanctionsFlag,
    existingDefault: a.existingDefault,
    governmentIdMasked: `PSN-••••-••••-${a.governmentIdLast4}`,
  };
}

@Controller('applicants')
@Roles(Role.LOAN_OFFICER, Role.APPROVER, Role.COMPLIANCE)
export class ApplicantsController {
  constructor(
    @InjectRepository(Applicant) private readonly applicants: Repository<Applicant>,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @Get()
  async list() {
    const today = this.clock.today();
    return (await this.applicants.find({ order: { fullName: 'ASC' } })).map((a) => toApplicantView(a, today));
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe()) id: string) {
    const a = await this.applicants.findOneBy({ id });
    if (!a) throw new NotFoundException(`Applicant ${id} not found`);
    return toApplicantView(a, this.clock.today());
  }
}
