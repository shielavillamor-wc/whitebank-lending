import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ALL_ROLES, REASON_CODES, replay, Role, sameDecision } from '@whitebank/core';
import { Repository } from 'typeorm';
import { Roles } from '../common/roles.decorator';
import { DecisionRecord } from '../database/entities';
import { storedResult } from './views';

@Controller()
export class DecisionRecordsController {
  constructor(@InjectRepository(DecisionRecord) private readonly records: Repository<DecisionRecord>) {}

  @Get('reason-codes')
  @Roles(...ALL_ROLES)
  reasonCodes() {
    return REASON_CODES;
  }

  /** Re-runs the stored inputs through the stored rule-set version (ADR 0004 R2). */
  @Get('decision-records/:id/replay')
  @Roles(Role.LOAN_OFFICER, Role.APPROVER, Role.COMPLIANCE)
  async replay(@Param('id', new ParseUUIDPipe()) id: string) {
    const record = await this.records.findOneBy({ id });
    if (!record) throw new NotFoundException(`Decision record ${id} not found`);
    const stored = storedResult(record);
    const replayed = replay(record.inputs, record.ruleSetVersion, record.scorecardVersion);
    return {
      decisionRecordId: record.id,
      applicationId: record.applicationId,
      ruleSetVersion: record.ruleSetVersion,
      scorecardVersion: record.scorecardVersion,
      matches: sameDecision(stored, replayed),
      stored,
      replayed,
    };
  }
}
