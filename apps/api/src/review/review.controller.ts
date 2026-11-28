import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ALL_ROLES, CREDIT_DECLINE_REASONS, INFO_ITEMS, OVERRIDE_REASONS, Role } from '@whitebank/core';
import { CurrentUser } from '../auth/current-user';
import { Roles } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { ApprovalDecisionDto, CreateInfoRequestDto, RecommendationDto } from './dto';
import { ReviewService } from './review.service';

const uuid = new ParseUUIDPipe();

@Controller()
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Post('applications/:id/info-requests')
  @Roles(Role.LOAN_OFFICER)
  requestInfo(@Param('id', uuid) id: string, @Body() dto: CreateInfoRequestDto, @CurrentUser() user: StaffUser) {
    return this.review.requestInfo(id, dto, user);
  }

  /** Demo-only: stands in for the borrower uploading documents (SIMULATED). */
  @Post('applications/:id/info-requests/:requestId/simulated-upload')
  @HttpCode(200)
  @Roles(Role.LOAN_OFFICER)
  simulatedUpload(@Param('id', uuid) id: string, @Param('requestId', uuid) requestId: string, @CurrentUser() user: StaffUser) {
    return this.review.simulateUpload(id, requestId, user);
  }

  @Post('applications/:id/recommendation')
  @Roles(Role.LOAN_OFFICER)
  recommend(@Param('id', uuid) id: string, @Body() dto: RecommendationDto, @CurrentUser() user: StaffUser) {
    return this.review.recommend(id, dto, user);
  }

  @Post('applications/:id/approval-decision')
  @Roles(Role.APPROVER)
  decide(@Param('id', uuid) id: string, @Body() dto: ApprovalDecisionDto, @CurrentUser() user: StaffUser) {
    return this.review.decide(id, dto, user);
  }

  /** Review history; contains applicant financial data, so loan operations are excluded. */
  @Get('applications/:id/review')
  @Roles(Role.LOAN_OFFICER, Role.APPROVER, Role.COMPLIANCE)
  history(@Param('id', uuid) id: string) {
    return this.review.review(id);
  }

  @Get('review-codes')
  @Roles(...ALL_ROLES)
  codes() {
    return { infoItems: INFO_ITEMS, overrideReasons: OVERRIDE_REASONS, declineReasons: CREDIT_DECLINE_REASONS };
  }
}
