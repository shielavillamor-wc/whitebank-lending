import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ALL_ROLES, Role } from '@whitebank/core';
import { CurrentUser } from '../auth/current-user';
import { Roles } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { ApplicationsService } from './applications.service';
import { DecisionService } from './decision.service';
import { CreateApplicationDto, ListApplicationsQuery } from './dto';
import { decisionView } from './views';

const uuid = new ParseUUIDPipe();

@Controller('applications')
export class ApplicationsController {
  constructor(
    private readonly applications: ApplicationsService,
    private readonly decisions: DecisionService,
  ) {}

  @Post()
  @Roles(Role.LOAN_OFFICER)
  capture(@Body() dto: CreateApplicationDto, @CurrentUser() user: StaffUser) {
    return this.applications.capture(dto, user);
  }

  @Get()
  @Roles(...ALL_ROLES)
  list(@Query() query: ListApplicationsQuery) {
    return this.applications.list(query.status);
  }

  @Get(':id')
  @Roles(...ALL_ROLES)
  get(@Param('id', uuid) id: string) {
    return this.applications.get(id);
  }

  @Get(':id/activity')
  @Roles(...ALL_ROLES)
  activity(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return this.applications.activity(id, user.role);
  }

  @Get(':id/decision')
  @Roles(Role.LOAN_OFFICER, Role.APPROVER, Role.LOAN_OPERATIONS, Role.COMPLIANCE)
  async decision(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return decisionView(await this.applications.decision(id), user.role);
  }

  /** Decides a stuck SUBMITTED application; a no-op returning the record if already decided. */
  @Post(':id/decision')
  @HttpCode(200)
  @Roles(Role.LOAN_OFFICER)
  async retryDecision(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return decisionView(await this.decisions.decideApplication(id, { requestedBy: user.id }), user.role);
  }
}
