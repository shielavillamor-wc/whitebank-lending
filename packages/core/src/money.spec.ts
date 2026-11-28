import {
  addOnInterest, centavosToString, formatPeso, isRateString, parseCentavos, parseRate, pesosToCentavos,
} from './money';

describe('money (ADR 0002)', () => {
  it('formats centavos as pesos', () => {
    expect(formatPeso(100000000n)).toBe('₱1,000,000.00');
    expect(formatPeso(5n)).toBe('₱0.05');
    expect(formatPeso(-123456n)).toBe('-₱1,234.56');
  });

  it('round-trips the integer-string wire format', () => {
    expect(centavosToString(15000000n)).toBe('15000000');
    expect(parseCentavos('15000000')).toBe(15000000n);
    expect(parseCentavos(centavosToString(-42n))).toBe(-42n);
  });

  it('rejects fractional or malformed centavo strings', () => {
    for (const bad of ['100.5', '1e5', '', ' 1', 'abc', '1,000']) {
      expect(() => parseCentavos(bad)).toThrow(RangeError);
    }
  });

  it('converts pesos with at most 2 decimals and rejects fractional centavos', () => {
    expect(pesosToCentavos('150000')).toBe(15000000n);
    expect(pesosToCentavos('0.07')).toBe(7n);
    expect(() => pesosToCentavos('1.005')).toThrow(RangeError);
  });

  it('validates and parses rate strings exactly', () => {
    expect(isRateString('1.2')).toBe(true);
    expect(isRateString('2.0')).toBe(true);
    expect(parseRate('1.2').toString()).toBe('1.2');
    for (const bad of ['1.', '.5', '-1', '1,2', 'x', '']) expect(isRateString(bad)).toBe(false);
    expect(() => parseRate('abc')).toThrow(RangeError);
  });

  it('computes add-on interest exactly (F2 counter-offer: 120,000 x 1.6% x 36)', () => {
    expect(addOnInterest(12000000n, '1.6', 36)).toBe(6912000n);
  });

  it('rounds interest half-up at exactly half a centavo', () => {
    // 25 centavos x 2% x 1 = 0.5 centavo -> 1
    expect(addOnInterest(25n, '2', 1)).toBe(1n);
    // 24 centavos x 2% x 1 = 0.48 centavo -> 0
    expect(addOnInterest(24n, '2', 1)).toBe(0n);
  });
});
