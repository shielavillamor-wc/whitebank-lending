/** Source of "today" as an ISO date (YYYY-MM-DD); injected so tests can pin the date. */
export interface Clock {
  today(): string;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(iso: string): [number, number, number] {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new RangeError(`Invalid ISO date "${iso}"`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
    throw new RangeError(`Invalid ISO date "${iso}"`);
  }
  return [y, mo, d];
}

/** Whole years between dateOfBirth and today (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = parts(dateOfBirth);
  const [ty, tm, td] = parts(today);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

/** isoDate plus n calendar days (YYYY-MM-DD), computed in UTC so time zones never shift it. */
export function addDays(isoDate: string, n: number): string {
  const [y, m, d] = parts(isoDate);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
