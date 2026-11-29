import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ALL_ROLES, Role } from '@whitebank/core';
import { CurrentUser } from '../auth/current-user';
import { Roles } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { BookingService } from './booking.service';

const uuid = new ParseUUIDPipe();

/** Offer, booking and loan account endpoints (design D7). State-changing POSTs take no body. */
@Controller()
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  /** Demo-only: stands in for the borrower accepting the offer and e-signing (SIMULATED). */
  @Post('applications/:id/simulated-acceptance')
  @Roles(Role.LOAN_OFFICER, Role.LOAN_OPERATIONS)
  accept(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return this.bookings.accept(id, user);
  }

  @Get('applications/:id/offer')
  @Roles(...ALL_ROLES)
  offer(@Param('id', uuid) id: string) {
    return this.bookings.offer(id);
  }

  @Post('applications/:id/booking')
  @Roles(Role.LOAN_OPERATIONS)
  submit(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return this.bookings.submit(id, user);
  }

  @Post('applications/:id/booking/approve')
  @HttpCode(200)
  @Roles(Role.LOAN_OPS_SUPERVISOR)
  approve(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return this.bookings.approve(id, user);
  }

  @Post('applications/:id/booking/retry')
  @HttpCode(200)
  @Roles(Role.LOAN_OPERATIONS, Role.LOAN_OPS_SUPERVISOR)
  retry(@Param('id', uuid) id: string, @CurrentUser() user: StaffUser) {
    return this.bookings.retry(id, user);
  }

  @Get('applications/:id/booking')
  @Roles(...ALL_ROLES)
  booking(@Param('id', uuid) id: string) {
    return this.bookings.booking(id);
  }

  @Get('loan-accounts/:accountNumber')
  @Roles(...ALL_ROLES)
  account(@Param('accountNumber') accountNumber: string) {
    return this.bookings.account(accountNumber);
  }
}
