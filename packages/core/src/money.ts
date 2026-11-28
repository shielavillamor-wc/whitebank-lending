import Decimal from 'decimal.js';

/**
 * Money rules (ADR 0002): integer centavos as bigint in code, integer strings on the
 * wire, decimal strings for rates. No JS number arithmetic on money.
 */
export type Centavos = bigint;

const INT_RE = /^-?\d+$/;
const RATE_RE = /^\d+(\.\d+)?$/;
const PESO_RE = /^-?\d+(\.\d{1,2})?$/;

/** Wire format: integer string, e.g. 15000000n -> "15000000". */
export function centavosToString(c: Centavos): string {
  return c.toString();
}

/** Parses an integer-string centavo amount. Rejects fractions, exponents and blanks. */
export function parseCentavos(value: string): Centavos {
  if (typeof value !== 'string' || !INT_RE.test(value)) {
    throw new RangeError(`Invalid centavo amount "${value}": expected an integer string`);
  }
  return BigInt(value);
}

/** Converts a peso decimal string with at most 2 decimals ("1500.25") to centavos. */
export function pesosToCentavos(pesos: string): Centavos {
  if (typeof pesos !== 'string' || !PESO_RE.test(pesos)) {
    throw new RangeError(`Invalid peso amount "${pesos}": at most 2 decimal places`);
  }
  return BigInt(new Decimal(pesos).times(100).toFixed(0));
}

/** Display only: 100000000n -> "₱1,000,000.00". */
export function formatPeso(c: Centavos): string {
  const negative = c < 0n;
  const abs = negative ? -c : c;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}₱${whole}.${cents}`;
}

export function isRateString(value: unknown): value is string {
  return typeof value === 'string' && RATE_RE.test(value);
}

/** Parses a percentage rate string ("1.6" = 1.6%) for calculation. */
export function parseRate(value: string): Decimal {
  if (!isRateString(value)) throw new RangeError(`Invalid rate "${value}": expected a decimal string`);
  return new Decimal(value);
}

/**
 * Add-on interest: principal × (monthlyRatePct / 100) × tenorMonths, rounded half-up to the
 * centavo once, on the total (ADR 0002 R4).
 */
export function addOnInterest(principal: Centavos, monthlyRatePct: string, tenorMonths: number): Centavos {
  if (!Number.isInteger(tenorMonths) || tenorMonths <= 0) throw new RangeError('tenorMonths must be a positive integer');
  const interest = new Decimal(principal.toString())
    .times(parseRate(monthlyRatePct))
    .dividedBy(100)
    .times(tenorMonths)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return BigInt(interest.toFixed(0));
}
