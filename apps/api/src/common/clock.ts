import { Global, Module } from '@nestjs/common';
import { Clock } from '@whitebank/core';

export const CLOCK = Symbol('CLOCK');

/** Today's date in the bank's timezone (Asia/Manila), as YYYY-MM-DD. */
export class SystemClock implements Clock {
  today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  }
}

/** One CLOCK for the whole app, so tests can pin "today" everywhere with a single override. */
@Global()
@Module({ providers: [{ provide: CLOCK, useClass: SystemClock }], exports: [CLOCK] })
export class ClockModule {}
