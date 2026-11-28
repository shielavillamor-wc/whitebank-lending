import {
  ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength,
} from 'class-validator';
import { codesOf, CREDIT_DECLINE_REASONS, INFO_ITEMS, INFO_REQUEST_DUE_DAYS, OVERRIDE_REASONS } from '@whitebank/core';
import type { CreditDeclineReason, InfoItem, OverrideReason, RecommendationAction } from '@whitebank/core';
import type { ApprovalAction } from '../database/entities/review.entities';

const ITEM_CODES = codesOf(INFO_ITEMS);
const OVERRIDE_CODES = codesOf(OVERRIDE_REASONS);
const DECLINE_CODES = codesOf(CREDIT_DECLINE_REASONS);
const RATIONALE_MESSAGE = 'Write a rationale of 10 to 4,000 characters.';

export class CreateInfoRequestDto {
  @IsArray({ message: 'Pick at least one item to request.' })
  @ArrayNotEmpty({ message: 'Pick at least one item to request.' })
  @IsIn(ITEM_CODES, { each: true, message: `items must be from ${ITEM_CODES.join(', ')}.` })
  items!: InfoItem[];

  @IsIn(INFO_REQUEST_DUE_DAYS, { message: `dueInDays must be ${INFO_REQUEST_DUE_DAYS.join(' or ')}.` })
  dueInDays!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;
}

export const RECOMMENDATION_ACTIONS: RecommendationAction[] = ['APPROVE', 'COUNTER_OFFER', 'DECLINE'];

export class RecommendationDto {
  @IsIn(RECOMMENDATION_ACTIONS, { message: `action must be one of ${RECOMMENDATION_ACTIONS.join(', ')}.` })
  action!: RecommendationAction;

  @IsOptional()
  @IsString({ message: 'amountCentavos must be an integer string of centavos, for example "12000000".' })
  @Matches(/^\d{1,15}$/, { message: 'amountCentavos must be an integer string of centavos, for example "12000000".' })
  amountCentavos?: string;

  @IsOptional()
  @IsInt({ message: 'tenorMonths must be a whole number of months.' })
  tenorMonths?: number;

  @IsOptional()
  @IsIn(OVERRIDE_CODES, { message: `overrideReason must be one of ${OVERRIDE_CODES.join(', ')}.` })
  overrideReason?: OverrideReason;

  @IsOptional()
  @IsIn(DECLINE_CODES, { message: `declineReason must be one of ${DECLINE_CODES.join(', ')}.` })
  declineReason?: CreditDeclineReason;

  @IsString({ message: RATIONALE_MESSAGE })
  @Length(10, 4000, { message: RATIONALE_MESSAGE })
  rationale!: string;
}

export const APPROVAL_ACTIONS: ApprovalAction[] = ['APPROVE', 'DECLINE', 'RETURN'];

export class ApprovalDecisionDto {
  @IsIn(APPROVAL_ACTIONS, { message: `action must be one of ${APPROVAL_ACTIONS.join(', ')}.` })
  action!: ApprovalAction;

  @IsOptional()
  @IsIn(DECLINE_CODES, { message: `declineReason must be one of ${DECLINE_CODES.join(', ')}.` })
  declineReason?: CreditDeclineReason;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Write a note for the officer.' })
  @MaxLength(4000)
  note?: string;

  @IsOptional()
  @IsBoolean()
  overrideAcknowledged?: boolean;
}
