import { ageOn } from './age';

describe('ageOn', () => {
  it('is one less the day before the birthday', () => expect(ageOn('1995-11-29', '2026-11-28')).toBe(30));
  it('increments on the birthday', () => expect(ageOn('1995-11-28', '2026-11-28')).toBe(31));
  it('stays incremented after the birthday', () => expect(ageOn('1995-11-27', '2026-11-28')).toBe(31));
  it('handles 29 February birthdays in non-leap years', () => expect(ageOn('2000-02-29', '2026-02-28')).toBe(25));
  it('rejects malformed dates', () => expect(() => ageOn('28/11/1995', '2026-11-28')).toThrow(RangeError));
  it('rejects impossible calendar dates', () => {
    expect(() => ageOn('1995-13-01', '2026-11-28')).toThrow(RangeError);
    expect(() => ageOn('1995-02-30', '2026-11-28')).toThrow(RangeError);
  });
});
