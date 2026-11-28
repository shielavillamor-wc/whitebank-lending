import { Type } from 'class-transformer';
import { Equals, IsDefined, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, ValidateNested } from 'class-validator';
import { APPLICATION_STATUSES, ApplicationStatus } from '@whitebank/core';

export class ConsentDto {
  @Equals(true, { message: 'Consent to the credit bureau check is required.' })
  creditCheck!: boolean;

  @Equals(true, { message: 'Consent to data processing (Data Privacy Act) is required.' })
  dataProcessing!: boolean;

  @Equals(true, { message: 'Acceptance of the terms and conditions is required.' })
  termsAccepted!: boolean;
}

export class CreateApplicationDto {
  @IsUUID('all', { message: 'applicantId must be the id of an existing applicant.' })
  applicantId!: string;

  @IsString({ message: 'productCode is required.' })
  @IsNotEmpty({ message: 'productCode is required.' })
  productCode!: string;

  @IsString({ message: 'amountCentavos must be an integer string of centavos, for example "15000000".' })
  @Matches(/^\d{1,15}$/, { message: 'amountCentavos must be an integer string of centavos, for example "15000000".' })
  amountCentavos!: string;

  @IsInt({ message: 'tenorMonths must be a whole number of months.' })
  tenorMonths!: number;

  @IsDefined({ message: 'consent is required.' })
  @IsObject({ message: 'consent is required.' })
  @ValidateNested()
  @Type(() => ConsentDto)
  consent!: ConsentDto;
}

export class ListApplicationsQuery {
  @IsOptional()
  @IsIn(APPLICATION_STATUSES, { message: `status must be one of ${APPLICATION_STATUSES.join(', ')}.` })
  status?: ApplicationStatus;
}
