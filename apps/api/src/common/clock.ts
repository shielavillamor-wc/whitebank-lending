import { Clock } from '@whitebank/core';

export const CLOCK = Symbol('CLOCK');

/** Today's date in the bank's timezone (Asia/Manila), as YYYY-MM-DD. */
export class SystemClock implements Clock {
  today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  }
}
