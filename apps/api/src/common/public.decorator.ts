import { SetMetadata } from '@nestjs/common';
export const IS_PUBLIC = 'isPublic';
/** Opts a route out of authentication (ADR 0003 R1). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
